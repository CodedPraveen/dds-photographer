"""In-process, synthetic-only visitor interaction prototype. No server launcher."""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from html import escape
from threading import RLock
import time
from uuid import uuid4
import json
import re

import psycopg

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response

from .engine import EvaluationImage, ProcessingCode
from .gallery_postgres import PostgresGalleryFaceRepository
from .images import ImageError, MAX_IMAGE_BYTES, preprocess_image
from .indexing import database
from .isolation import check_environment
from .phase3_search import Phase3GallerySearch, SearchConfig, SearchError


NOTICE_VERSION = "synthetic-provisional-v1-NOT-APPROVED"
MAX_QUERY_HOLD_SECONDS = 300
MAX_SESSION_SECONDS = 900
MAX_UPLOADS = 3
MAX_SEARCHES = 5
SESSION_COOKIE = "dds_synthetic_phase4"


class PrototypeError(ValueError):
    pass


@dataclass
class Session:
    gallery: str
    visitor: str
    expires_at: float
    consent: bool = False
    pending: bytearray | None = field(default=None, repr=False)
    pending_until: float = 0
    face_count: int = 0
    uploads: int = 0
    searches: int = 0
    allowed_media: set[str] = field(default_factory=set, repr=False)
    events: list[dict] = field(default_factory=list, repr=False)

    def clear(self):
        if self.pending is not None:
            self.pending[:] = b"\x00" * len(self.pending)
        self.pending = None
        self.pending_until = 0
        self.face_count = 0
        self.allowed_media.clear()


class Phase4Prototype:
    """Trusted operator provisions synthetic sessions; requests cannot create them."""

    def __init__(self, engine, *, threshold: float, clock=time.monotonic):
        check_environment()
        self.search = Phase3GallerySearch(engine)
        self.config = SearchConfig(engine.recognition_model, threshold)
        self.clock = clock
        self.sessions: dict[str, Session] = {}
        self.lock = RLock()
        self.faces = PostgresGalleryFaceRepository()

    def issue_session(self, gallery: str, visitor: str, *, synthetic: bool, adult_fixture: bool):
        self.faces.validate_scope(gallery, visitor)
        if synthetic is not True or adult_fixture is not True:
            raise PrototypeError("synthetic adult fixture assertions required")
        check_environment()
        token = uuid4().hex + uuid4().hex
        with self.lock:
            self.sessions[token] = Session(gallery, visitor, self.clock() + MAX_SESSION_SECONDS)
        return token

    def _event(self, session, action):
        session.events.append({"action": action, "gallery_id": session.gallery,
                               "visitor_ref": session.visitor, "notice_version": NOTICE_VERSION,
                               "at_utc": datetime.now(timezone.utc).isoformat()})

    def _session(self, token, gallery):
        check_environment()
        self.faces.validate_scope(gallery)
        session = self.sessions.get(token)
        if session is None or session.gallery != gallery:
            raise PrototypeError("unauthorized_gallery")
        now = self.clock()
        if now >= session.expires_at:
            session.clear()
            session.consent = False
            self._event(session, "session_expired")
            raise PrototypeError("session_expired")
        if session.pending is not None and now >= session.pending_until:
            session.clear()
            self._event(session, "query_expired")
        return session

    def consent(self, token, gallery, accepted, notice_version):
        with self.lock:
            session = self._session(token, gallery)
            if accepted is not True or notice_version != NOTICE_VERSION:
                raise PrototypeError("explicit_provisional_consent_required")
            session.consent = True
            self._event(session, "consent_granted")
            return {"status": "consented", "notice_version": NOTICE_VERSION}

    def upload(self, token, gallery, data):
        with self.lock:
            session = self._session(token, gallery)
            if not session.consent:
                raise PrototypeError("consent_required")
            if session.uploads >= MAX_UPLOADS:
                raise PrototypeError("upload_limit")
            session.uploads += 1
            session.clear()
            if not isinstance(data, bytes) or not 0 < len(data) <= MAX_IMAGE_BYTES:
                raise PrototypeError("invalid_or_oversized_selfie")
            try:
                preprocess_image(data)
            except ImageError:
                raise PrototypeError("invalid_selfie") from None
            scan = self.search.engine.scan(EvaluationImage(data, True))
            if scan.code != ProcessingCode.OK:
                raise PrototypeError(str(scan.code))
            session.clear()
            session.pending = bytearray(data)
            session.pending_until = self.clock() + MAX_QUERY_HOLD_SECONDS
            session.face_count = len(scan.faces)
            self._event(session, "synthetic_query_validated")
            return {"status": "face_selection_required" if len(scan.faces) > 1 else "ready_to_search",
                    "face_count": len(scan.faces), "expires_in_seconds": MAX_QUERY_HOLD_SECONDS}

    def run_search(self, token, gallery, face_index, *, offset=0, limit=20):
        with self.lock:
            session = self._session(token, gallery)
            if not session.consent:
                raise PrototypeError("consent_required")
            if session.pending is None:
                raise PrototypeError("synthetic_selfie_required")
            if session.searches >= MAX_SEARCHES:
                raise PrototypeError("search_limit")
            if session.face_count > 1 and face_index is None:
                raise PrototypeError("multiple_query_faces_require_selection")
            config = SearchConfig(self.config.model, self.config.threshold, limit, offset)
            session.searches += 1
            try:
                result = self.search.search(gallery, EvaluationImage(bytes(session.pending), True),
                                            config, face_index=face_index)
            except SearchError as error:
                self._event(session, "search_failed")
                raise PrototypeError(str(error)) from None
            session.allowed_media.update(item["media_id"] for item in result["results"])
            self._event(session, "search_completed")
            return {"status": "matches" if result["results"] else "no_match",
                    "gallery_id": gallery, "total_photographs": result["total_photographs"],
                    "offset": offset, "limit": limit, "model": result["model"],
                    "search_latency_ms": result["search_latency_ms"],
                    "results": [{"media_id": item["media_id"],
                                 "matching_face_count": item["matching_face_count"]}
                                for item in result["results"]]}

    def clear(self, token, gallery):
        with self.lock:
            session = self._session(token, gallery)
            session.clear()
            self._event(session, "query_cleared")
            return {"status": "cleared"}

    def withdraw(self, token, gallery):
        with self.lock:
            session = self._session(token, gallery)
            session.clear()
            session.consent = False
            self._event(session, "consent_withdrawn")
            return {"status": "withdrawn"}

    def purge_expired(self):
        with self.lock:
            now = self.clock()
            for token, session in list(self.sessions.items()):
                if now >= session.expires_at:
                    session.clear()
                    del self.sessions[token]
                elif session.pending is not None and now >= session.pending_until:
                    session.clear()

    def media(self, token, gallery, media):
        with self.lock:
            session = self._session(token, gallery)
            if not session.consent or media not in session.allowed_media:
                raise PrototypeError("media_not_authorized")
            self.faces.validate_scope(media)
            with database() as connection:
                row = connection.execute("""
                    SELECT m.image FROM ai_private.evaluation_index_media m
                    JOIN ai_private.evaluation_index_galleries g USING (gallery_id)
                    JOIN ai_private.evaluation_index_jobs j ON j.id=m.desired_job
                    WHERE m.gallery_id=%s AND m.media_id=%s AND g.active
                      AND m.ready AND m.authorized AND m.image IS NOT NULL
                      AND m.revision=j.revision AND j.status IN ('succeeded','partial')
                      AND j.model_id=%s AND j.model_version=%s
                """, (gallery, media, *self.config.model)).fetchone()
            if row is None:
                raise PrototypeError("media_not_authorized")
            return bytes(row[0])


def _page(gallery):
    name = escape(gallery)
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Find my photos — synthetic evaluation</title>
<style>
:root{{font-family:system-ui,sans-serif;color:#f5f1e9;background:#17191b}}
*{{box-sizing:border-box}}body{{margin:0}}main{{max-width:960px;margin:auto;padding:1.25rem}}
header{{display:flex;justify-content:space-between;gap:1rem;align-items:center;border-bottom:1px solid #565656}}
h1{{font-size:clamp(2rem,6vw,4rem);line-height:1.08}}button,input{{font:inherit}}
button{{background:#d4b78a;color:#17191b;border:0;padding:.8rem 1rem;cursor:pointer;border-radius:.25rem}}
button:focus-visible,input:focus-visible{{outline:3px solid #fff;outline-offset:3px}}
.card{{background:#24282b;border:1px solid #555;padding:1.25rem;margin:1rem 0;border-radius:.5rem}}
.warning{{color:#ffda91;font-weight:700}}.actions{{display:flex;gap:.75rem;flex-wrap:wrap}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:1rem}}
.grid img{{width:100%;aspect-ratio:4/3;object-fit:cover}}[hidden]{{display:none!important}}
@media(max-width:600px){{main{{padding:1rem}}header{{display:block}}button{{width:100%}}}}
</style></head><body><main><header><p>DDS Photographer · Internal evaluation</p><p>{name}</p></header>
<h1>Find my photos</h1><p class="warning">SYNTHETIC PROTOTYPE · NOT APPROVED FOR VISITORS</p>
<p>Browse the gallery without face search, or try this isolated synthetic demonstration.</p>
<section class="card" id="notice"><h2>Optional face search — provisional notice, NOT APPROVED</h2>
<p>A synthetic selfie is checked for faces, embedded in memory, and compared only with indexed synthetic photographs in this gallery. Possible matches can be wrong or incomplete. The selfie and returned media IDs are held in memory for up to five minutes for selection and pagination; results are shown in this browser. A provisional consent event is kept in process memory until the session ends. No external provider receives the image. Clear or withdraw to erase the pending bytes and results. Production retention, processors, deletion and notice wording require separate approval.</p>
<label><input id="agree" type="checkbox"> I opt in to this synthetic demonstration</label>
<div class="actions"><button id="consent">Continue</button><button id="decline">Continue without search</button></div></section>
<section class="card" id="upload" hidden><h2>Choose a synthetic selfie</h2>
<p>PNG only. A face is required. Multiple faces require your selection.</p>
<input id="file" type="file" accept="image/png" aria-label="Synthetic selfie PNG">
<button id="send">Check image</button><div id="selection" hidden><label for="face">Face number</label>
<select id="face"><option value="" selected disabled>Choose a face</option></select></div><button id="find" hidden>Find possible matches</button></section>
<section class="card" aria-live="polite"><h2>Results</h2><p id="status">Choose whether to try face search.</p>
<div id="results" class="grid"></div><div class="actions"><button id="more" hidden>More results</button>
<button id="again" hidden>Search again</button><button id="clear" hidden>Clear results</button>
<button id="withdraw" hidden>Withdraw prototype consent</button></div></section>
<script>
const gallery={name!r};let offset=0,faceIndex=null;
const $=id=>document.getElementById(id), status=message=>$('status').textContent=message;
async function call(path, options={{}}){{const response=await fetch('/prototype/'+encodeURIComponent(gallery)+'/'+path,
{{credentials:'same-origin',cache:'no-store',...options}});let body=await response.json();
if(!response.ok)throw Error(body.code||'request_failed');return body}}
function reset(){{$('results').replaceChildren();$('more').hidden=true;$('find').hidden=true;
$('selection').hidden=true;$('face').replaceChildren(new Option('Choose a face','',true,true));
$('face').selectedIndex=0;$('file').value='';offset=0;faceIndex=null}}
$('decline').onclick=()=>{{$('notice').hidden=true;status('Face search declined. Gallery browsing stays available.')}};
$('consent').onclick=async()=>{{if(!$('agree').checked){{status('Explicit opt-in is required.');return}}
try{{await call('consent',{{method:'POST',headers:{{'Content-Type':'application/json'}},
body:JSON.stringify({{accepted:true,notice_version:'{NOTICE_VERSION}'}})}});
$('notice').hidden=true;$('upload').hidden=false;$('withdraw').hidden=false;status('Choose a synthetic PNG.')}}
catch(error){{status(error.message)}}}};
$('send').onclick=async()=>{{const file=$('file').files[0];if(!file){{status('Choose a synthetic PNG.');return}}
reset();status('Checking image…');try{{const data=await file.arrayBuffer();const body=await call('selfie',
{{method:'POST',headers:{{'Content-Type':'image/png'}},body:data}});
if(body.face_count>1){{$('selection').hidden=false;for(let i=0;i<body.face_count;i++){{
const option=document.createElement('option');option.value=i;option.textContent='Face '+(i+1);$('face').append(option)}}
status('Choose the face to search.')}}else{{status('One face found. Ready to search.')}}
$('find').hidden=false}}catch(error){{status('Image check failed: '+error.message)}}}};
$('find').onclick=async()=>{{if(!$('selection').hidden&&!$('face').value){{status('Choose a face first.');return}}
faceIndex=$('selection').hidden?null:Number($('face').value);offset=0;await find()}};
async function find(){{status('Searching this gallery…');try{{const body=await call('search',
{{method:'POST',headers:{{'Content-Type':'application/json'}},body:JSON.stringify({{face_index:faceIndex,offset}})}});
if(offset===0)$('results').replaceChildren();for(const item of body.results){{const card=document.createElement('article');
card.className='card';const img=document.createElement('img');img.alt='Possible matching photograph';
img.src='/prototype/'+encodeURIComponent(gallery)+'/media/'+encodeURIComponent(item.media_id);
const label=document.createElement('p');label.textContent=item.matching_face_count+' matching face(s)';
card.append(img,label);$('results').append(card)}}offset+=body.results.length;
$('more').hidden=offset>=body.total_photographs;$('again').hidden=false;$('clear').hidden=false;
status(body.total_photographs?body.total_photographs+' possible matching photograph(s).':'No possible matches. Try another synthetic image.')}}
catch(error){{status('Search failed: '+error.message)}}}}
$('more').onclick=find;$('again').onclick=async()=>{{try{{await call('clear',{{method:'POST'}});reset();status('Choose another synthetic image.')}}catch(error){{status(error.message)}}}};
$('clear').onclick=async()=>{{try{{await call('clear',{{method:'POST'}});reset();status('Results cleared.')}}catch(error){{status(error.message)}}}};
$('withdraw').onclick=async()=>{{try{{await call('withdraw',{{method:'POST'}});reset();$('upload').hidden=true;
$('notice').hidden=false;$('agree').checked=false;$('withdraw').hidden=true;status('Prototype consent withdrawn.')}}
catch(error){{status(error.message)}}}};
</script></main></body></html>'''


def create_app(prototype: Phase4Prototype):
    """ASGI app for in-process tests only; no production mount or server entrypoint."""
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        try:
            check_environment()
            if request.client is None or request.client.host != "127.0.0.1":
                raise PrototypeError("internal_evaluation_only")
            response = await call_next(request)
            response.headers["Cache-Control"] = "no-store"
            return response
        except (PrototypeError, SearchError, ValueError) as error:
            return JSONResponse({"code": str(error)}, status_code=403,
                                headers={"Cache-Control": "no-store"})
        except psycopg.Error:
            return JSONResponse({"code": "database_unavailable"}, status_code=503,
                                headers={"Cache-Control": "no-store"})

    async def json_body(request):
        if request.headers.get("content-type") != "application/json":
            raise PrototypeError("json_required")
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > 1024:
                raise PrototypeError("invalid_request")
            data.extend(chunk)
        try:
            body = json.loads(data)
        except (UnicodeError, ValueError):
            raise PrototypeError("invalid_request") from None
        if not isinstance(body, dict):
            raise PrototypeError("invalid_request")
        return body

    def scope(request, gallery):
        return request.cookies.get(SESSION_COOKIE), gallery

    @app.get("/prototype/{gallery}")
    async def page(request: Request, gallery: str):
        with prototype.lock:
            prototype._session(*scope(request, gallery))
        return HTMLResponse(_page(gallery), headers={"Cache-Control": "no-store",
                                                   "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; object-src 'none'"})

    @app.post("/prototype/{gallery}/consent")
    async def consent(request: Request, gallery: str):
        body = await json_body(request)
        return prototype.consent(*scope(request, gallery), body.get("accepted"), body.get("notice_version"))

    @app.post("/prototype/{gallery}/selfie")
    async def selfie(request: Request, gallery: str):
        with prototype.lock:
            session = prototype._session(*scope(request, gallery))
            if not session.consent:
                raise PrototypeError("consent_required")
        if request.headers.get("content-type") != "image/png":
            raise PrototypeError("png_required")
        length = request.headers.get("content-length")
        if length is not None:
            if not re.fullmatch(r"[0-9]{1,10}", length) or int(length) > MAX_IMAGE_BYTES:
                raise PrototypeError("invalid_or_oversized_selfie")
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > MAX_IMAGE_BYTES:
                raise PrototypeError("invalid_or_oversized_selfie")
            data.extend(chunk)
        try:
            return prototype.upload(*scope(request, gallery), bytes(data))
        finally:
            data[:] = b"\x00" * len(data)

    @app.post("/prototype/{gallery}/search")
    async def search(request: Request, gallery: str):
        body = await json_body(request)
        return prototype.run_search(*scope(request, gallery), body.get("face_index"),
                                    offset=body.get("offset", 0), limit=body.get("limit", 20))

    @app.post("/prototype/{gallery}/clear")
    async def clear(request: Request, gallery: str):
        return prototype.clear(*scope(request, gallery))

    @app.post("/prototype/{gallery}/withdraw")
    async def withdraw(request: Request, gallery: str):
        return prototype.withdraw(*scope(request, gallery))

    @app.get("/prototype/{gallery}/media/{media}")
    async def media(request: Request, gallery: str, media: str):
        data = prototype.media(*scope(request, gallery), media)
        return Response(data, media_type="image/png", headers={"Cache-Control": "no-store"})

    return app
