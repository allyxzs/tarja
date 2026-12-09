"""Local, ephemeral API: original PDFs never leave this process."""
from __future__ import annotations

import time
import uuid
from collections import OrderedDict

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .core import MAX_BYTES, MAX_MARKS, Mark, find_text, image, info, redact

app = FastAPI(title="Tarja API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"], allow_methods=["GET", "POST"], allow_headers=["*"])
_documents: OrderedDict[str, tuple[float, bytes, str]] = OrderedDict()
_exports: OrderedDict[str, tuple[float, bytes]] = OrderedDict()
TTL = 1800


class SearchRequest(BaseModel):
    term: str = Field(min_length=2, max_length=120)


class MarkRequest(BaseModel):
    page: int
    x0: float
    y0: float
    x1: float
    y1: float


class RedactRequest(BaseModel):
    marks: list[MarkRequest] = Field(min_length=1, max_length=MAX_MARKS)
    terms: list[str] = Field(default_factory=list, max_length=50)
    remove_metadata: bool = True


def _doc(key: str) -> tuple[bytes, str]:
    item = _documents.get(key)
    if item is None or time.time() - item[0] > TTL:
        _documents.pop(key, None)
        raise HTTPException(404, "Sessão expirada. Importe o PDF novamente.")
    _documents.move_to_end(key)
    return item[1], item[2]


@app.get("/api/health")
def health():
    return {"status": "ok", "version": "0.1.0"}


@app.post("/api/documents")
async def upload(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(415, "Selecione um arquivo .pdf.")
    data = await file.read(MAX_BYTES+1)
    await file.close()
    try:
        details = info(data)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    key = uuid.uuid4().hex
    _documents[key] = (time.time(), data, file.filename.rsplit("/",1)[-1].rsplit("\\",1)[-1])
    while len(_documents) > 5:
        _documents.popitem(last=False)
    return {"id": key, "filename": _documents[key][2], **details}


@app.get("/api/documents/{key}/pages/{page}")
def page_image(key: str, page: int):
    data, _ = _doc(key)
    try:
        return Response(image(data, page), media_type="image/png", headers={"Cache-Control": "no-store"})
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.post("/api/documents/{key}/search")
def search(key: str, body: SearchRequest):
    data, _ = _doc(key)
    try:
        matches = find_text(data, body.term)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"matches": [mark.__dict__ for mark in matches]}


@app.post("/api/documents/{key}/redact")
def export(key: str, body: RedactRequest):
    data, filename = _doc(key)
    try:
        output, report = redact(data, [Mark(**m.model_dump()) for m in body.marks], body.terms, body.remove_metadata)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    token = uuid.uuid4().hex
    _exports[token] = (time.time(), output)
    while len(_exports) > 5:
        _exports.popitem(last=False)
    return {"export_id": token, "filename": filename[:-4]+"-tarjado.pdf", "report": report}


@app.get("/api/exports/{token}")
def download(token: str):
    item = _exports.pop(token, None)
    if item is None or time.time() - item[0] > TTL:
        raise HTTPException(404, "Download expirado. Exporte novamente.")
    return Response(item[1], media_type="application/pdf", headers={"Content-Disposition": 'attachment; filename="tarja-documento.pdf"', "Cache-Control": "no-store"})
