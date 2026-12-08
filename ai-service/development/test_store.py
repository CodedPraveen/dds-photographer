import os
from uuid import UUID, uuid4

import pytest

from development.store import DevelopmentStore


pytestmark = pytest.mark.skipif(not os.getenv("DDS_DEV_FACE_DATABASE_URL"), reason="development database not configured")


def test_development_lifecycle_and_isolation():
    suffix = uuid4().hex[:10]
    gallery_a = f"dev-gallery-a-{suffix}"
    gallery_b = f"dev-gallery-b-{suffix}"
    participant = f"participant-a-{suffix}"
    media = f"media-1-{suffix}"
    store = DevelopmentStore()
    store.create_gallery(gallery_a, "auth-a")
    store.create_gallery(gallery_b, "auth-b")
    store.create_participant(participant, "participant-auth")
    consent = UUID(store.grant_consent(participant, gallery_a, "dev-v1"))
    assert consent
    with pytest.raises(ValueError, match="authorization"):
        store.register_media(gallery_b, media, 1, b"bytes", authorization_ref="auth-a", model=("sface", "dev"))
    store.register_media(gallery_a, media, 1, b"bytes", authorization_ref="auth-a", model=("sface", "dev"))
    assert store.require_active_consent(participant, gallery_a) == str(consent)
    with pytest.raises(ValueError, match="stale"):
        store.register_media(gallery_a, media, 1, b"new", authorization_ref="auth-a", model=("sface", "dev"))
    store.delete_media(gallery_a, media)
    store.withdraw_consent(str(consent))
