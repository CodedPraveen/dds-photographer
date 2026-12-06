from fastapi import APIRouter, HTTPException, Request

router = APIRouter()


@router.get("/health", include_in_schema=False)
def health_check():
    return {
        "status": "ok",
        "service": "dds-ai-service",
    }


@router.get("/ready", include_in_schema=False)
def readiness_check(request: Request):
    if not getattr(request.app.state, "ready", False):
        raise HTTPException(status_code=503)
    return {"status": "ok", "code": "ready", "face_search_enabled": False}
