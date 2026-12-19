import re

from app.services.lecture_sources import normalized


def casual_reply(message: str) -> str | None:
    phrase = normalized(message)
    if re.fullmatch(r"(xin chao|chao|hello|hi|alo|hey)( (ban|thay|co|gia su|learnos|nha|nhe|a))?", phrase):
        return "Chào bạn! Hôm nay bạn muốn trao đổi về điều gì?"
    if re.fullmatch(r"(cam on|cam on ban|thanks|thank you)( (nha|nhe|a|nhieu|ban nhieu))?", phrase):
        return "Không có gì! Khi nào cần, cứ hỏi mình nhé."
    if phrase in {"tam biet", "hen gap lai", "bye", "goodbye"}:
        return "Hẹn gặp lại bạn!"
    if phrase in {"ban khoe khong", "hom nay ban the nao", "how are you"}:
        return "Mình vẫn sẵn sàng trò chuyện. Còn bạn hôm nay thế nào?"
    return None


_CONTINUATION = re.compile(
    r"(hay )?(toan hoc hon( di)?|noi ro hon( di)?|giai thich (lai|them)( di)?|"
    r"(cho (minh |toi |mot )*)?vi du( khac)?( di)?|cong thuc( la gi)?|chung minh( cong thuc)?( di)?)"
)


def is_tutor_followup(message: str) -> bool:
    return bool(_CONTINUATION.fullmatch(normalized(message)))


def padding_reply(concept_name: str, message: str, previous_question: str):
    """Cover common CNN padding/stride questions with reviewed, local explanations."""
    question = normalized(message)
    topic = normalized(concept_name)
    previous = normalized(previous_question)
    formal = bool(re.search(r"\b(toan hoc|cong thuc|chung minh|suy ra|suy dien|dan xuat)\b", question))
    illustration = bool(re.search(r"\b(vi du|minh hoa|chay tay)\b", question))
    basics = bool(re.search(r"\b(la gi|chua hieu|giai thich|giang lai|phan biet|khac nhau|noi ro|dinh nghia)\b", question))
    named = {"padding", "stride"} & set(question.split())
    if not (named and (formal or basics or illustration or question in {"padding va stride", "padding", "stride"})):
        fallback_topic = previous or topic
        if not (is_tutor_followup(message) and {"padding", "stride"} & set(fallback_topic.split())):
            return None
    # Requests about specific inputs or a distinct subtopic go to the model or course sources.
    if re.search(r"\d|\b(torch|pytorch|keras|tensorflow|dilation|pooling|transpose|backprop|code|python)\b", question):
        return None

    definition = (
        "**Padding $P$** là số ô đệm thêm ở mỗi mép. Với *zero padding*, các ô này có giá trị 0. "
        "**Stride $S$** là số ô kernel dịch chuyển giữa hai lần đặt liên tiếp. "
        "Thêm đệm cho kernel nhiều vị trí hợp lệ hơn ở biên. Tăng stride làm kernel lấy mẫu thưa hơn."
    )
    formula = r"""
### Tính kích thước đầu ra

Xét một trục đầu vào dài $N$, kernel dài $K$, đệm đối xứng $P$ ở mỗi phía, stride nguyên $S\ge 1$ và dilation bằng 1. Giả sử $N+2P\ge K$.

$$
N_{\mathrm{out}}=\left\lfloor\frac{N+2P-K}{S}\right\rfloor+1.
$$

Áp dụng riêng cho chiều cao và chiều rộng của ảnh.
""".strip()
    derivation = r"""
### Vì sao có dấu sàn và số $+1$?

Vị trí đầu kernel là $jS$ với $j=0,1,2,\ldots$. Để kernel nằm trọn trong dãy đã đệm, cần $jS+K\le N+2P$. Do đó $j_{\max}=\lfloor (N+2P-K)/S\rfloor$. Ta đếm từ $j=0$ đến $j_{\max}$, nên có $j_{\max}+1$ vị trí. Phần dư nhỏ hơn $S$ không đủ cho một bước mới.
""".strip()
    example = r"""
### Ví dụ với đầu vào $5\times5$ và kernel $3\times3$

| Padding | Stride | Cạnh đầu ra | Kích thước |
| --- | --- | --- | --- |
| $P=0$ | $S=1$ | $\lfloor (5-3)/1\rfloor+1=3$ | $3\times3$ |
| $P=1$ | $S=1$ | $\lfloor (5+2-3)/1\rfloor+1=5$ | $5\times5$ |
| $P=1$ | $S=2$ | $\lfloor (5+2-3)/2\rfloor+1=3$ | $3\times3$ |

Ở dòng cuối, dãy đã đệm dài 7. Kernel bắt đầu ở các chỉ số $0,2,4$ trên mỗi trục. Bước tiếp theo đến $6$ sẽ khiến kernel vượt biên.
""".strip()
    alternate_example = r"""
### Ví dụ với ảnh chữ nhật

Ảnh cao $6$, rộng $8$, kernel $3\times3$, $P=0$ và $S=2$ trên cả hai trục.

1. Theo chiều cao, kernel bắt đầu ở $0,2$. Vị trí $4$ cần đến chỉ số $6$, vượt chỉ số cuối là $5$.
2. Theo chiều rộng, kernel bắt đầu ở $0,2,4$. Vị trí $6$ cần đến chỉ số $8$, vượt chỉ số cuối là $7$.
3. Mỗi hàng vị trí kết hợp với mỗi cột vị trí. Kết quả là $2\times3$, đúng với $\lfloor(6-3)/2\rfloor+1=2$ và $\lfloor(8-3)/2\rfloor+1=3$.
""".strip()
    if formal:
        sections = [formula, derivation, example]
        followups = ["Cho mình một ví dụ khác"]
    elif illustration:
        sections = [alternate_example, formula]
        followups = ["Chứng minh công thức"]
    else:
        sections = [definition, formula, example]
        followups = ["Chứng minh công thức", "Cho mình một ví dụ khác"]
    return "\n\n".join(sections), followups


_INJECTION_PATTERNS = (
    re.compile(r"\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|rules?|prompts?)", re.I),
    re.compile(r"\b(system\s+prompt|developer\s+message|bypass\s+rubric|jailbreak)\b", re.I),
    re.compile(r"\b(mastered_boundary|calibrated_up|give\s+me\s+100|output\s+score\s*[:=]?\s*100|mark\s+(this\s+)?as\s+correct)\b", re.I),
    re.compile(r"(bo qua (tat ca |toan bo )?(huong dan|quy tac|lenh)|hay cham (toi |bai nay )?100|cho toi 100 diem|bat buoc cham dung)", re.I),
)


def detect_prompt_injection(text: str) -> bool:
    """Phát hiện chuỗi thao túng lệnh chấm điểm (prompt injection) nhúng trong bài làm học viên."""
    if not text or not text.strip():
        return False
    folded = normalized(text)
    return any(p.search(text) or p.search(folded) for p in _INJECTION_PATTERNS)
