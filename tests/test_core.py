from io import BytesIO

import pymupdf
import pytest
from PIL import Image
from fastapi.testclient import TestClient

from tarja.api import app
from tarja.core import Mark, find_text, info, redact


def sample_pdf() -> bytes:
    doc = pymupdf.open()
    page = doc.new_page(width=500, height=400)
    page.insert_text((50, 80), "CODIGO-PRIVADO-123", fontsize=18)
    page.insert_text((50, 130), "TEXTO PUBLICO", fontsize=18)
    doc.set_metadata({"title": "Documento de teste", "author": "Autor de teste"})
    data = doc.tobytes()
    doc.close()
    return data


def test_search_redact_and_reopen_output():
    original = sample_pdf()
    hits = find_text(original, "CODIGO-PRIVADO-123")
    assert len(hits) == 1
    output, report = redact(original, hits, ["CODIGO-PRIVADO-123"], True)
    with pymupdf.open(stream=output, filetype="pdf") as doc:
        assert "CODIGO-PRIVADO-123" not in doc[0].get_text()
        assert "TEXTO PUBLICO" in doc[0].get_text()
        assert not doc.metadata.get("title")
        assert not doc.metadata.get("author")
    assert report["status"] == "verified"
    assert report["marks"] == 1


def test_invalid_rect_and_unredacted_search_term():
    original = sample_pdf()
    with pytest.raises(ValueError, match="Área inválida"):
        redact(original, [Mark(0, -.1, 0, .2, .2)], [], False)
    # A manually marked area elsewhere cannot claim the searched term was removed.
    with pytest.raises(ValueError, match="verificação"):
        redact(original, [Mark(0, .7, .7, .9, .9)], ["CODIGO-PRIVADO-123"], False)


def test_api_upload_search_export_and_single_use_download():
    client = TestClient(app)
    response = client.post("/api/documents", files={"file": ("exemplo.pdf", BytesIO(sample_pdf()), "application/pdf")})
    assert response.status_code == 200, response.text
    key = response.json()["id"]
    assert info(sample_pdf())["pages"] == 1
    preview = client.get(f"/api/documents/{key}/pages/0")
    assert preview.status_code == 200 and preview.content.startswith(b"\x89PNG")
    hits = client.post(f"/api/documents/{key}/search", json={"term": "CODIGO-PRIVADO-123"}).json()["matches"]
    result = client.post(f"/api/documents/{key}/redact", json={"marks": hits, "terms": ["CODIGO-PRIVADO-123"], "remove_metadata": True})
    assert result.status_code == 200, result.text
    token = result.json()["export_id"]
    exported = client.get(f"/api/exports/{token}")
    assert exported.content.startswith(b"%PDF")
    assert client.get(f"/api/exports/{token}").status_code == 404
    assert client.post("/api/documents", files={"file": ("not.pdf", b"not a pdf", "application/pdf")}).status_code == 422


def test_redaction_replaces_pixels_in_embedded_image():
    picture = Image.new("RGB", (200, 200), (240, 30, 30))
    image_bytes = BytesIO()
    picture.save(image_bytes, format="PNG")
    doc = pymupdf.open()
    page = doc.new_page(width=200, height=200)
    page.insert_image(page.rect, stream=image_bytes.getvalue())
    original = doc.tobytes()
    doc.close()
    output, report = redact(original, [Mark(0, .3, .3, .7, .7)], [], False)
    with pymupdf.open(stream=output, filetype="pdf") as exported:
        pix = exported[0].get_pixmap()
        offset = (100 * pix.width + 100) * pix.n
        assert max(pix.samples[offset:offset+3]) < 80
    assert report["status"] == "verified"


def test_rotated_page_is_rejected():
    doc = pymupdf.open()
    page = doc.new_page()
    page.set_rotation(90)
    payload = doc.tobytes()
    doc.close()
    with pytest.raises(ValueError, match="rotação"):
        info(payload)
