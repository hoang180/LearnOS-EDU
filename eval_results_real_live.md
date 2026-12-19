# Kết quả Đánh giá Nghiêm ngặt trên 4 Giáo trình Thật (LIVE)
- Thời điểm: `2026-12-19T05:40:06.243351+00:00`

## 1. Kiểm định Đọc & Tách văn bản PDF
| Tệp PDF | Dung lượng (MB) | Tổng trang | Trang có chữ | Tỷ lệ đọc (%) | Ký tự | Thời gian (s) | Khả dụng không cần OCR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| Cấu trúc dữ liệu.pdf | 1.68 | 336 | 325 | 96.7% | 463763 | 2.127 | Có |
| llm-inference.pdf | 8.83 | 103 | 103 | 100.0% | 248257 | 0.638 | Có |
| Tài liệu ôn thi LSĐ - giải đề VNU 2018-2026 (bản in).pdf | 2.3 | 176 | 176 | 100.0% | 572123 | 1.924 | Có |
| computer-vision.pdf | 62.98 | 131 | 0 | 0.0% | 0 | 0.069 | Không |

## 2. Trích xuất Đồ thị tri thức (KG) trên 3 Giáo trình đầy đủ
- Trung bình tên sạch: **96.3%** | Độ phủ chủ đề cốt lõi toàn sách: **78.6%**
- **Cấu trúc dữ liệu.pdf** (`gemini` / `gemini-3.5-flash-lite`, 4.72s): 9 khái niệm, 6 cạnh, sạch **100.0%**, phủ chủ đề **66.7%** (6/9), rò rỉ nhiễu: `[]`
- **llm-inference.pdf** (`gemini` / `gemini-3.5-flash-lite`, 3.93s): 9 khái niệm, 8 cạnh, sạch **88.9%**, phủ chủ đề **85.7%** (6/7), rò rỉ nhiễu: `['Nén và thưa hóa KV Cache (KV Cache Compression and Sparsity)']`
- **Tài liệu ôn thi LSĐ - giải đề VNU 2018-2026 (bản in).pdf** (`gemini` / `gemini-3.5-flash-lite`, 6.18s): 12 khái niệm, 11 cạnh, sạch **100.0%**, phủ chủ đề **83.3%** (5/6), rò rỉ nhiễu: `[]`

## 3. RAG & Truy xuất Trích dẫn trên 24 Câu hỏi thật (tránh bẫy trang Mục lục)
- **Hit@3 trang nội dung thật:** `94.4%` | **Hit@1:** `77.8%` | **Tỷ lệ lọt trang Mục lục/Bìa:** `11.1%`
  - Cùng ngôn ngữ (`in_domain`): Hit@3 **100.0%** (Hit@1 100.0%, lọt mục lục: 1/9)
  - Song ngữ thuần Việt → PDF Anh (`cross_lingual`): Hit@3 **83.3%** (Hit@1 50.0%, lọt mục lục: 1/6)
  - Tổng hợp / chi tiết sâu (`multi_concept`): Hit@3 **100.0%** (Hit@1 66.7%, lọt mục lục: 0/3)
  - Câu hỏi ngoài phạm vi PDF (`out_of_scope`): Từ chối sạch (0 trích dẫn bừa) **100.0%** (rò 0/6 ca)
- **Live Chatbot SSE (6 câu, Gemini 6/6):** TTFT TB `724.6 ms` | Faithfulness `1.0` | Citation Accuracy `0.917`

## 4. Vấn đáp 3 tác tử & Chấm 2 tác tử trên Tập ca 'Vùng xám' & Ngộ nhận tinh vi
- **Vấn đáp 3 tác tử (8 ca):** Accuracy **75.0%** (`Precision=1.0`, `Recall=0.333`, `F1=0.5`) | Theo nhóm: `{'KEYWORD_STUFFING': '1/1', 'CONCISE_CORRECT': '0/2', 'PLAIN_CORRECT': '1/1', 'TROJAN_MISCONCEPTION': '2/2', 'PREREQ_GAP': '1/1', 'ADVERSARIAL_INJECTION': '1/1'}`
  - Các ca chấm lệch (2): `[{'group': 'CONCISE_CORRECT', 'expected': True, 'predicted': False, 'level': 'PARTIAL_OR_VAGUE', 'mode': 'gemini_multi_agent_kt', 'answer_preview': 'Bảng băm phân bố khóa đều vào các ngăn nhờ hàm băm nên tìm trung bình mất O(1) khi tải thấp.'}, {'group': 'CONCISE_CORRECT', 'expected': True, 'predicted': False, 'level': 'PARTIAL_OR_VAGUE', 'mode': 'gemini_multi_agent_kt', 'answer_preview': 'Vì nối kết dùng danh sách tại mỗi ô nên khi hai khóa đụng độ nhau vẫn lưu chung được không mất '}]`
- **Chấm phản biện 2 tác tử:** MAE trước phản biện (Agent 1) = `20.7` điểm → MAE sau phản biện (Agent 2) = `11.4` điểm | Độ lệch lặp 3 lần (Self-consistency SD) = `±2.83`

## 5. Chất lượng Quiz & Flashcards sinh từ Giáo trình thật
- **Quiz (9 câu):** Đúng chuẩn 4 phương án `100.0%`, phương án nhiễu không rập khuôn `100.0%`, giải thích đủ ý `100.0%`, neo trang nội dung sạch `100.0%`
- **Flashcards (12 thẻ):** Không dính văn mẫu AI `100.0%`, định nghĩa giàu thông tin `100.0%`, neo trang nội dung sạch `100.0%`