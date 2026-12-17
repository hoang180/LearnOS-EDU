import re
import unicodedata


def normalized(text):
    folded = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    return " ".join(re.findall(r"[a-z0-9]+", "".join(c for c in folded if not unicodedata.combining(c))))


def find_lecture_source(name, documents):
    """Rank passages on numbered PDF pages; never invent a page for legacy plain text."""
    phrases = [normalized(label) for label in re.split(r"[()]", name) if label.strip()]
    terms = set(normalized(name).split()) - {"va", "cua", "la", "in", "the", "of"}
    best_score, best = 0, None
    for doc in documents:
        sections = re.split(r"(?m)^--- Trang (\d+) ---\s*\n?", doc.extracted_text or "")
        for page, body in zip(sections[1::2], sections[2::2]):
            words = body.split()
            for start in range(0, len(words), 60):
                excerpt = " ".join(words[start:start + 90])
                folded = " " + normalized(excerpt) + " "
                coverage = len(terms.intersection(folded.split())) / max(1, len(terms))
                exact = any(phrase and f" {phrase} " in folded for phrase in phrases)
                if not exact and (coverage < 0.8 or len(terms) < 2):
                    continue
                score = int(exact) + coverage
                if score > best_score:
                    best_score = score
                    best = {"document_id": doc.id, "filename": doc.filename, "page": int(page), "excerpt": excerpt}
    return best
