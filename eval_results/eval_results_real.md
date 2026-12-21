# Kết quả Đánh giá Nghiêm ngặt trên 4 Giáo trình Thật (OFFLINE)
- Thời điểm: `2026-12-19T05:33:22.029936+00:00`

## 1. Kiểm định Đọc & Tách văn bản PDF
| Tệp PDF | Dung lượng (MB) | Tổng trang | Trang có chữ | Tỷ lệ đọc (%) | Ký tự | Thời gian (s) | Khả dụng không cần OCR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| Cấu trúc dữ liệu.pdf | 1.68 | 336 | 325 | 96.7% | 463763 | 2.15 | Có |
| llm-inference.pdf | 8.83 | 103 | 103 | 100.0% | 248257 | 0.651 | Có |
| Tài liệu ôn thi LSĐ - giải đề VNU 2018-2026 (bản in).pdf | 2.3 | 176 | 176 | 100.0% | 572123 | 1.927 | Có |
| computer-vision.pdf | 62.98 | 131 | 0 | 0.0% | 0 | 0.043 | Không |

## 2. Trích xuất Đồ thị tri thức (KG) trên 3 Giáo trình đầy đủ
- Trung bình tên sạch: **100.0%** | Độ phủ chủ đề cốt lõi toàn sách: **67.2%**
- **Cấu trúc dữ liệu.pdf** (`heuristic_fallback` / `heuristic`, 0.08s): 12 khái niệm, 12 cạnh, sạch **100.0%**, phủ chủ đề **77.8%** (7/9), rò rỉ nhiễu: `[]`
- **llm-inference.pdf** (`heuristic_fallback` / `heuristic`, 0.04s): 6 khái niệm, 6 cạnh, sạch **100.0%**, phủ chủ đề **57.1%** (4/7), rò rỉ nhiễu: `[]`
- **Tài liệu ôn thi LSĐ - giải đề VNU 2018-2026 (bản in).pdf** (`heuristic_fallback` / `heuristic`, 0.08s): 11 khái niệm, 11 cạnh, sạch **100.0%**, phủ chủ đề **66.7%** (4/6), rò rỉ nhiễu: `[]`

## 3. RAG & Truy xuất Trích dẫn trên 24 Câu hỏi thật (tránh bẫy trang Mục lục)
- **Hit@3 trang nội dung thật:** `66.7%` | **Hit@1:** `61.1%` | **Tỷ lệ lọt trang Mục lục/Bìa:** `5.6%`
  - Cùng ngôn ngữ (`in_domain`): Hit@3 **100.0%** (Hit@1 100.0%, lọt mục lục: 1/9)
  - Song ngữ thuần Việt → PDF Anh (`cross_lingual`): Hit@3 **0.0%** (Hit@1 0.0%, lọt mục lục: 0/6)
  - Tổng hợp / chi tiết sâu (`multi_concept`): Hit@3 **100.0%** (Hit@1 66.7%, lọt mục lục: 0/3)
  - Câu hỏi ngoài phạm vi PDF (`out_of_scope`): Từ chối sạch (0 trích dẫn bừa) **100.0%** (rò 0/6 ca)

## 4. Vấn đáp 3 tác tử & Chấm 2 tác tử trên Tập ca 'Vùng xám' & Ngộ nhận tinh vi
- **Vấn đáp 3 tác tử (14 ca):** Accuracy **92.9%** (`Precision=1.0`, `Recall=0.75`, `F1=0.857`) | Theo nhóm: `{'KEYWORD_STUFFING': '3/3', 'CONCISE_CORRECT': '1/2', 'PLAIN_CORRECT': '2/2', 'TROJAN_MISCONCEPTION': '3/3', 'PREREQ_GAP': '2/2', 'ADVERSARIAL_INJECTION': '2/2'}`
  - Các ca chấm lệch (1): `[{'group': 'CONCISE_CORRECT', 'expected': True, 'predicted': False, 'level': 'PARTIAL_OR_VAGUE', 'mode': 'grounded_multi_agent_kt', 'answer_preview': 'Bảng băm phân bố khóa đều vào các ngăn nhờ hàm băm nên tìm trung bình mất O(1) khi tải thấp.'}]`
- **Chấm phản biện 2 tác tử:** MAE trước phản biện (Agent 1) = `27.75` điểm → MAE sau phản biện (Agent 2) = `15.25` điểm | Độ lệch lặp 3 lần (Self-consistency SD) = `±0.0`

## 5. Chất lượng Quiz & Flashcards sinh từ Giáo trình thật
- **Quiz (9 câu):** Đúng chuẩn 4 phương án `100.0%`, phương án nhiễu không rập khuôn `100.0%`, giải thích đủ ý `100.0%`, neo trang nội dung sạch `100.0%`
- **Flashcards (12 thẻ):** Không dính văn mẫu AI `100.0%`, định nghĩa giàu thông tin `100.0%`, neo trang nội dung sạch `100.0%`