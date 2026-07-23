from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path

from lxml import etree
from PIL import Image
from pypdf import PdfReader


W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
CP = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
DC = "http://purl.org/dc/elements/1.1/"
DCTERMS = "http://purl.org/dc/terms/"
NS = {"w": W, "cp": CP, "dc": DC, "dcterms": DCTERMS}


def read_xml(zf: zipfile.ZipFile, name: str):
    if name not in zf.namelist():
        return None
    return etree.fromstring(zf.read(name))


def node_text(node) -> str:
    chunks: list[str] = []
    for el in node.iter():
        local = etree.QName(el).localname
        if local in {"t", "delText", "instrText"} and el.text:
            chunks.append(el.text)
        elif local == "tab":
            chunks.append("\t")
        elif local in {"br", "cr"}:
            chunks.append("\n")
    return "".join(chunks).strip()


def paragraph_record(p) -> dict:
    text = node_text(p)
    pstyle = p.find("./w:pPr/w:pStyle", NS)
    style = pstyle.get(f"{{{W}}}val") if pstyle is not None else None
    deleted = [node_text(x) for x in p.findall(".//w:del", NS) if node_text(x)]
    inserted = [node_text(x) for x in p.findall(".//w:ins", NS) if node_text(x)]
    comments = [
        x.get(f"{{{W}}}id")
        for x in p.findall(".//w:commentRangeStart", NS)
        if x.get(f"{{{W}}}id") is not None
    ]
    return {
        "type": "paragraph",
        "style": style,
        "text": text,
        "insertions": inserted,
        "deletions": deleted,
        "comment_ids": comments,
    }


def table_record(tbl) -> dict:
    rows = []
    for tr in tbl.findall("./w:tr", NS):
        cells = []
        for tc in tr.findall("./w:tc", NS):
            parts = [node_text(p) for p in tc.findall(".//w:p", NS)]
            cells.append("\n".join(x for x in parts if x))
        rows.append(cells)
    return {"type": "table", "rows": rows}


def extract_docx(path: Path, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path) as zf:
        doc = read_xml(zf, "word/document.xml")
        body = doc.find("./w:body", NS)
        blocks = []
        for child in body:
            local = etree.QName(child).localname
            if local == "p":
                rec = paragraph_record(child)
                if rec["text"] or rec["insertions"] or rec["deletions"] or rec["comment_ids"]:
                    blocks.append(rec)
            elif local == "tbl":
                blocks.append(table_record(child))

        comments = []
        comments_root = read_xml(zf, "word/comments.xml")
        if comments_root is not None:
            for c in comments_root.findall("./w:comment", NS):
                comments.append(
                    {
                        "id": c.get(f"{{{W}}}id"),
                        "author": c.get(f"{{{W}}}author"),
                        "date": c.get(f"{{{W}}}date"),
                        "text": node_text(c),
                    }
                )

        notes = {}
        for label, xml_name, item_name in [
            ("footnotes", "word/footnotes.xml", "footnote"),
            ("endnotes", "word/endnotes.xml", "endnote"),
        ]:
            root = read_xml(zf, xml_name)
            vals = []
            if root is not None:
                for item in root.findall(f"./w:{item_name}", NS):
                    ident = item.get(f"{{{W}}}id")
                    text = node_text(item)
                    if text:
                        vals.append({"id": ident, "text": text})
            notes[label] = vals

        core = {}
        core_root = read_xml(zf, "docProps/core.xml")
        if core_root is not None:
            for el in core_root:
                core[etree.QName(el).localname] = el.text

        settings = read_xml(zf, "word/settings.xml")
        track_revisions = bool(
            settings is not None and settings.find(".//w:trackRevisions", NS) is not None
        )

        media = []
        for name in sorted(n for n in zf.namelist() if n.startswith("word/media/")):
            blob = zf.read(name)
            item = {"name": name, "bytes": len(blob)}
            try:
                from io import BytesIO

                with Image.open(BytesIO(blob)) as img:
                    item.update({"width": img.width, "height": img.height, "format": img.format})
            except Exception:
                pass
            media.append(item)

    data = {
        "source": str(path),
        "core_properties": core,
        "track_revisions_enabled": track_revisions,
        "blocks": blocks,
        "comments": comments,
        **notes,
        "media": media,
    }
    (out_dir / "structure.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    lines = []
    for i, block in enumerate(blocks, 1):
        if block["type"] == "paragraph":
            lines.append(f"[P{i} style={block['style']}] {block['text']}")
            for ins in block["insertions"]:
                lines.append(f"  [INSERT] {ins}")
            for dele in block["deletions"]:
                lines.append(f"  [DELETE] {dele}")
            if block["comment_ids"]:
                lines.append(f"  [COMMENT_IDS] {','.join(block['comment_ids'])}")
        else:
            lines.append(f"[TABLE{i}]")
            for row in block["rows"]:
                lines.append(" | ".join(row))
    if comments:
        lines.append("\n[COMMENTS]")
        for c in comments:
            lines.append(f"{c['id']} | {c['author']} | {c['date']} | {c['text']}")
    if media:
        lines.append("\n[MEDIA]")
        for m in media:
            lines.append(json.dumps(m, ensure_ascii=False))
    (out_dir / "extracted.txt").write_text("\n".join(lines), encoding="utf-8")


def extract_pdf(path: Path, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reader = PdfReader(str(path))
    pages = []
    for i, page in enumerate(reader.pages, 1):
        try:
            text = page.extract_text() or ""
        except Exception as exc:
            text = f"[TEXT EXTRACTION ERROR: {exc}]"
        annotations = []
        annots = page.get("/Annots") or []
        for ref in annots:
            try:
                obj = ref.get_object()
                annotations.append(
                    {
                        "subtype": str(obj.get("/Subtype")),
                        "contents": str(obj.get("/Contents") or ""),
                        "title": str(obj.get("/T") or ""),
                    }
                )
            except Exception as exc:
                annotations.append({"error": str(exc)})
        pages.append({"page": i, "text": text, "annotations": annotations})
    data = {
        "source": str(path),
        "page_count": len(reader.pages),
        "metadata": {str(k): str(v) for k, v in (reader.metadata or {}).items()},
        "pages": pages,
    }
    (out_dir / "structure.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "extracted.txt").write_text(
        "\n\n".join(f"===== PAGE {p['page']} =====\n{p['text']}" for p in pages),
        encoding="utf-8",
    )


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("usage: extract_sources.py <pdf|docx> <source> <out_dir>")
    kind, source, out_dir = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    if kind == "pdf":
        extract_pdf(source, out_dir)
    elif kind == "docx":
        extract_docx(source, out_dir)
    else:
        raise SystemExit(f"unsupported kind: {kind}")


if __name__ == "__main__":
    main()
