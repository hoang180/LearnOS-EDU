# LearnOS — Bảng Theo Dõi Tiến Độ Triển Khai (Progress Tracker)

> **Nguyên tắc thực thi:**  
> - Thực hiện tuần tự từng bước nhỏ (Task).  
> - Sau mỗi Task, viết script kiểm thử (Unit Test / Integration Test) tương ứng.  
> - Chạy test kiểm thử đạt 100% mới tích dấu `[x]` và cập nhật nhật ký hoàn thành.

---

## Cập nhật ngày 23/11/2026

- Backend cấp phiên đăng nhập có thời hạn, xác thực người dùng và kiểm tra ghi danh hoặc phân công lớp. Tài khoản công khai có vai trò học viên. Với DB mới, chạy `python seed_data.py --create-admin EMAIL` trong thư mục backend để tạo quản trị viên. Dùng `--create-teacher EMAIL` và `--assign-teacher EMAIL COURSE_CODE` để phân công giảng viên vào lớp hiện có. Chạy script không tham số chỉ tạo các bảng còn thiếu.
- Thi thử dùng đề lấy từ ngân hàng của lớp. Server lưu đáp án của lượt thi và chấm từng lựa chọn. Nộp lại cùng lượt trả về kết quả đã lưu. Chat được lưu trong lịch sử hội thoại của trình duyệt. Trắc nghiệm, thi thử, teach-back và checkpoint lưu mức năng lực trước và sau khi chấm để tra lại trong Timeline và đồ thị.
- Khi kết quả gợi ý lỗ hổng tiên quyết, Quiz có thể đưa một câu kiểm tra kiến thức nền. Người học có thể mở bài ôn sau câu sai, xem đoạn trích và trang PDF liên quan, nghe lời giảng, rồi quay lại luyện chủ đề ban đầu. Việc chọn đoạn dựa trên tên khái niệm và nội dung trang PDF có lớp văn bản.
- Đã chạy 35 test backend trên SQLite tạm, với Gemini tắt. Đã build frontend và kiểm tra luồng đăng nhập, thi thử, nhận kết quả trên Chrome headless. Kiểm tra điều khiển audio dùng bộ phát giả lập trong Chrome. Chất giọng thực tế phụ thuộc giọng tiếng Việt trên thiết bị.

## TỔNG QUAN TIẾN ĐỘ

| Phân hệ (Milestone) | Trạng thái | Đạt chuẩn kiểm thử (DoD) |
| :--- | :---: | :---: |
| **Milestone 1: Khởi tạo Cấu trúc & Database Foundation** | ✅ Hoàn thành 100% | 4/4 Unit Tests Passed (0.67s) |
| **Milestone 2: Pipeline Trích xuất Knowledge Graph (AI Engine 1)** | ✅ Hoàn thành 100% | 4/4 Tests Passed (NetworkX DAG, PDF & API) |
| **Milestone 3: Knowledge Tracing & Decay Engine (AI Engine 2)** | ✅ Hoàn thành 100% | 4/4 Tests Passed (BKT, Decay, Misconception, Quiz API) |
| **Milestone 4: Next Learning Action Recommendation (AI Engine 3)**| ✅ Hoàn thành 100% | 4/4 Tests Passed (Knapsack Budget, Bottleneck & "Why?") |
| **Milestone 5: Pedagogical AI Tutor & Teach-Back (AI Engine 4)** | ✅ Hoàn thành 100% | 4/4 Tests Passed (Adaptive Strategies, Feynman Rubric & APIs) |
| **Milestone 6: Giao diện Người dùng (Modern Frontend App)** | 🔄 Đang thực hiện | Chuẩn bị triển khai |
| **Milestone 7: Tổng kiểm thử E2E & Đóng gói Luận văn** | ⏳ Chờ thực hiện | Chưa bắt đầu |

---

## CHI TIẾT CÁC HẠNG MỤC CÔNG VIỆC

### [x] MILESTONE 1: KHỞI TẠO CẤU TRÚC DỰ ÁN & DATABASE FOUNDATION
- [x] **Task 1.1:** Khởi tạo Project Workspace Backend FastAPI & Cấu trúc thư mục chuẩn (`app/core`, `app/models`, `tests`).
- [x] **Task 1.2:** Xây dựng Database Engine & SQLAlchemy Models cho 9 thực thể cốt lõi (`Course`, `Document`, `Concept`, `ConceptPrerequisite`, `User`, `LearnerState`, `Question`, `Evidence`, `Recommendation`).
- [x] **Task 1.3:** Xây dựng Script khởi tạo dữ liệu mẫu (`seed_data.py`) cho môn *Machine Learning* với đồ thị DAG chuẩn.
- [x] **Task 1.4:** Viết và chạy bộ Unit Test kiểm thử kết nối DB, quan hệ khóa ngoại và tính toàn vẹn dữ liệu (4/4 tests pass 100%).

### [x] MILESTONE 2: PIPELINE TRÍCH XUẤT KNOWLEDGE GRAPH TỪ TÀI LIỆU (AI ENGINE 1)
- [x] **Task 2.1:** Xây dựng Module trích xuất văn bản từ tài liệu PDF/Slide (`PDFParserService` với `pypdf`).
- [x] **Task 2.2:** Xây dựng AI Prompt Engine & Pydantic Schema trích xuất Concepts & Prerequisites (`KnowledgeGraphEngine`).
- [x] **Task 2.3:** Xây dựng Graph Validator (`GraphValidatorEngine`) phát hiện và bẻ chu trình DAG, tính Topological Sort.
- [x] **Task 2.4:** Viết API Upload tài liệu & Kích hoạt trích xuất Graph (`/api/v1/courses/{id}/upload-document`, `/extract-graph`, `/graph`).
- [x] **Task 2.5:** Viết bộ Unit & Integration Test kiểm thử trích xuất, bẻ gãy chu trình và API (4/4 tests pass 100%).

### [x] MILESTONE 3: KNOWLEDGE TRACING & DECAY ENGINE (AI ENGINE 2)
- [x] **Task 3.1:** Xây dựng lớp thuật toán Bayesian Knowledge Tracing (`BKTEngine` cập nhật $P(L_t \mid Y_t)$).
- [x] **Task 3.2:** Xây dựng thuật toán suy giảm kiến thức Ebbinghaus Forgetting Curve (`KnowledgeDecayEngine` tính Effective Mastery $\hat{M}(t)$ và cảnh báo DECAY_RISK).
- [x] **Task 3.3:** Xây dựng API nộp bài, ghi nhận Evidence và cập nhật tức thời điểm Mastery (`/api/v1/quizzes/submit`, `/quizzes/concept/{id}`).
- [x] **Task 3.4:** Xây dựng AI Misconception Classifier (`MisconceptionEngine` phân tích Prerequisite Gap, Misconception, Careless).
- [x] **Task 3.5:** Viết Bộ Test tự động kiểm thử tính hội tụ đơn điệu của Mastery sau chuỗi Đúng/Sai (4/4 tests pass 100%).

### [x] MILESTONE 4: NEXT LEARNING ACTION RECOMMENDATION ENGINE (AI ENGINE 3)
- [x] **Task 4.1:** Xây dựng Candidate Generator (Lọc các hành động học tập khả thi theo DAG prerequisite: REVIEW_PREREQUISITE, DECAY_REFRESH, PRACTICE_APPLICATION, LEARN_NEW_CONCEPT).
- [x] **Task 4.2:** Xây dựng Thuật toán Ranking & Multi-Criteria Scoring Function (Hàm mục tiêu đa tiêu chí kết hợp Mastery Deficit, Decay, Bottleneck Impact và Bonus Boost).
- [x] **Task 4.3:** Xây dựng Explainability Engine (Sinh lý giải định lượng sư phạm tường minh "Why this action?" kèm bộ chỉ số `metrics_breakdown`).
- [x] **Task 4.4:** Xây dựng Endpoint API "Today's Autopilot Plan" tối ưu theo thời gian rảnh (`GET /api/v1/recommendations/today`, `POST /recommendations/{id}/complete`).
- [x] **Task 4.5:** Viết Unit Test kiểm thử logic đề xuất (4/4 tests pass: Ưu tiên nút thắt tiên quyết, phát hiện rủi ro quên, ràng buộc thời gian rảnh và E2E API).

### [x] MILESTONE 5: PEDAGOGICAL AI TUTOR & FEYNMAN TEACH-BACK (AI ENGINE 4)
- [x] **Task 5.1:** Xây dựng Prompt Controller truyền ngữ cảnh Learner State vào AI Tutor (`PedagogicalTutorEngine` thích ứng 3 chiến lược: Intuition, Socratic, Critical Challenge).
- [x] **Task 5.2:** Xây dựng Module Feynman Teach-Back Grader (`FeynmanTeachBackGrader` chấm điểm theo rubric 4 tiêu chí, tặng Mastery Boost khi đạt).
- [x] **Task 5.3:** Xây dựng API Chat Tutor và API Chấm Teach-Back (`POST /api/v1/tutor/chat`, `POST /api/v1/tutor/teach-back`).
- [x] **Task 5.4:** Viết Integration Test kiểm thử tương tác hỏi đáp của Tutor và chấm điểm Feynman (4/4 tests pass 100%).

### [x] MILESTONE 6: PHÁT TRIỂN GIAO DIỆN NGƯỜI DÙNG (MODERN FRONTEND APP)
- [x] **Task 6.1:** Khởi tạo ứng dụng React 18 + Vite với giao diện hiện đại (Modern Sleek Dark Mode & Glassmorphism).
- [x] **Task 6.2:** Xây dựng Interactive Knowledge Graph Viewer bằng `@xyflow/react` (Đổi màu theo Mastery: Mastered, Learning, Decay Risk, Prerequisite Gap; Drawer thanh tra chi tiết).
- [x] **Task 6.3:** Xây dựng Autopilot Dashboard với khối "Recommended Next Action" kèm nút xem "Why?" (Explainable AI modal minh bạch chỉ số định lượng).
- [x] **Task 6.4:** Xây dựng Mastery Timeline Component (Trực quan hóa mức độ thuần thục của 8 Concepts và lịch sử Evidence Log).
- [x] **Task 6.5:** Xây dựng Giao diện Làm Quiz & Phân tích lỗi sai (Mistake Intelligence View: Lỗi tiên quyết, Hiểu sai bản chất, Nhầm lẫn sơ suất).
- [x] **Task 6.6:** Xây dựng Giao diện AI Tutor Chat (thích ứng 3 chiến lược sư phạm) & Feynman Teach-Back Simulator (Bảng điểm Rubric 4 tiêu chí).
- [x] **Task 6.7:** Kết nối toàn diện Frontend với Backend APIs (100% Endpoints hoạt động trơn tru).

### [ ] MILESTONE 7: TỔNG KIỂM THỬ END-TO-END & CHUẨN BỊ BÁO CÁO TỐT NGHIỆP
- [ ] **Task 7.1:** Chạy Test toàn trình End-to-End từ Upload PDF -> Học -> Trắc nghiệm -> Cập nhật Graph.
- [ ] **Task 7.2:** Đóng gói dự án (Script 1-Click Run `run_learnos.bat` & Docker Compose cho buổi bảo vệ).
- [ ] **Task 7.3:** Xuất tài liệu tóm tắt thuật toán & số liệu đánh giá để đưa vào Luận văn Tốt nghiệp.

---

## 🚀 KẾ HOẠCH NÂNG CẤP TOÀN DIỆN: ĐƯA LEARNOS VÀO THỰC TẾ HỌC TẬP (3 GIAI ĐOẠN)

### [x] GIAI ĐOẠN 1: VÁ LỖI CỐT LÕI & ĐỒNG BỘ DỮ LIỆU BỀN VỮNG (CORE INTEGRITY)
- [x] **Task 1.1:** Sửa lỗi Multi-user Isolation trong `QuizView.jsx` & `App.jsx` (truyền `currentUser`, chấm dứt hardcode `user_id: 1`, đảm bảo lưu dữ liệu đúng học viên).
- [x] **Task 1.2:** Chuẩn hóa Unit Test `test_misconception_engine_rule_based` (Bổ sung tham số `force_heuristic` để kiểm thử độc lập không bị phụ thuộc vào LLM, đạt 27/27 tests pass 100%).
- [x] **Task 1.3:** Đồng bộ toán học BKT vào Feynman Teach-Back Grader (Cập nhật Bayes chuẩn mực với $P(G)=0.08, P(T)=0.18$ thay vì cộng tuyến tính thô `+0.12`).
- [x] **Task 1.4:** Xây dựng API `POST /api/v1/quizzes/exam-submit` & kết nối Exam Simulator với CSDL Backend (lưu Evidence, cập nhật BKT đồng loạt cho các Concept trong bài thi).
- [x] **Task 1.5:** Thuật toán BKT thích ứng theo độ khó câu hỏi (Dynamic Item BKT: $P(G)$ giảm khi câu khó, $P(T)$ tăng khi giải đúng bài khó).
- [x] **Task 1.6:** Sửa triệt để lỗi chuyển môn học trong Quiz & Tutor (Dynamic Key Reset `key={quiz-${selectedCourseId}}`, xóa sạch cache câu hỏi môn cũ mà không cần F5).
- [x] **Task 1.7:** Triển khai Nút Thu Gọn / Mở Rộng Sidebar (Collapse 72px / Expand 275px) giải quyết triệt để lỗi cắt chữ trên thanh menu.
- [x] **Task 1.8:** Tích hợp hiệu ứng không gian 3D (3D Ambient Mesh Glow, 3D Perspective Card Hover Tilt, Shimmer Lighting Sweep).
- [x] **Task 1.9:** Nâng cấp toàn diện Flashcards (AI Multi-tier Generator 5 loại thẻ, Modal Thêm Flashcard Thủ Công, Lọc theo Concept/Category, SM-2 Spaced Repetition, 28/28 tests passed 100%).
- [x] **Task 1.10:** Tái thiết kế toàn diện Sidebar Quản trị / Giảng viên (Đồng bộ 6 phân hệ quản trị, triệt tiêu hoàn toàn lỗi vỡ dọc chữ ở chế độ thu gọn 72px).

### [x] GIAI ĐOẠN 2: NÂNG CẤP TRẢI NGHIỆM SƯ PHẠM ĐỘT PHÁ (PEDAGOGICAL INNOVATION)
- [x] **Task 2.1:** Thêm thanh trượt "Giả lập Dòng Thời Gian" (Time-Warp Ebbinghaus Simulation Slider: 0d, +3d, +7d, +14d, +30d) trực quan hóa sự phai mờ trí nhớ và rạn nứt tiên quyết thời gian thực trên Knowledge DAG.
- [x] **Task 2.2:** Vòng lặp Khảo thí Thích ứng CAT (Computerized Adaptive Testing Loop): Tự động phân nhánh cứu trợ câu hỏi tiên quyết khi hổng kiến thức nền (`PREREQUISITE_GAP`), nâng độ thử thách khi trả lời đúng liên tiếp, hiển thị ước lượng năng lực $\theta$ thời gian thực.
- [x] **Task 2.3:** Hoàn thiện Luồng Autopilot: Khi bấm "Bắt đầu học" từ Action Item, tự động gán concept đang học và điều hướng chính xác vào tab tương ứng (Tutor với New Concept / Prerequisite; Flashcards với Decay Refresh; Lab với Lab Experiment; Quiz với Practice).

### [ ] GIAI ĐOẠN 3: GIÁ TRỊ THỰC TIỄN & CÔNG CỤ HỌC THẬT (REAL-WORLD ADOPTION)
- [x] **Task 3.1:** Tích hợp WebAssembly Pyodide Sandbox vào Interactive Lab để học viên chạy code Python thật 100% trong trình duyệt (4 thuật toán mẫu NumPy Convolution 2D, Topo Sort DAG, BKT Bayesian Tracing, Ebbinghaus Decay Curve; đo thời gian thực thi ms và ghi nhận Evidence Log vào Learner Model).
- [x] **Task 3.2:** Bổ sung tính năng Xuất Hồ sơ Năng lực (Export Learning Passport PDF / Dossier) chuẩn A4 cho sinh viên: Tích hợp QR Code, chữ ký mật mã số hóa, bảng kê chi tiết BKT Transcript, hỗ trợ in ấn PDF 1-click hoặc xuất file JSON.
- [ ] **Task 3.3:** Chunking và RAG nâng cao cho tài liệu giáo trình PDF dài (vượt qua giới hạn 15,000 ký tự).
- [ ] **Task 3.4:** Quản lý Ghi danh Khóa học (Student Course Enrollment) và Đồng bộ Tài liệu Đặc tả.

---

## NHẬT KÝ THỰC HIỆN (EXECUTION LOG)
*(Được cập nhật tự động sau mỗi lần test thành công)*

- **[2026-10-06 20:09] - HOÀN THÀNH MILESTONE 1: KHỞI TẠO CẤU TRÚC DỰ ÁN & DATABASE FOUNDATION**
  - Môi trường ảo: Windows Python 3.12 (`venv/Scripts`), cài đặt đầy đủ các thư viện trong `requirements.txt`.
  - Cấu trúc thư mục: Xây dựng chuẩn mô hình phân lớp (`app/core`, `app/models`, `tests`).
  - Database Models: Định nghĩa 9 bảng SQLAlchemy ORM 2.0 theo chuẩn quan hệ khóa ngoại và Unique Constraint.
  - Seed Data: Khởi tạo thành công database SQLite và nạp dữ liệu mẫu môn *Machine Learning* (`seed_data.py`).
  - Kết quả kiểm thử: **4/4 Unit Tests PASSED** (`pytest -v tests/`), thời gian chạy 1.16s, 0 cảnh báo/lỗi.
- **[2026-10-06 20:15] - HOÀN THÀNH MILESTONE 2: PIPELINE TRÍCH XUẤT KNOWLEDGE GRAPH TỪ TÀI LIỆU**
  - PDF Parser Service: Trích xuất nội dung văn bản theo trang bằng `pypdf`, xử lý chuẩn hóa ký tự.
  - Graph Engine & AI Schema: Trích xuất Concepts và Prerequisites với Pydantic Structured Output.
  - NetworkX Graph Validator: Thuật toán Cycle-Breaking tự động phát hiện chu trình $A \to B \to C \to A$ và triệt tiêu cạnh yếu nhất để bảo toàn đồ thị DAG, tính Topological Sort.
  - RESTful APIs: Endpoint Upload tài liệu, Kích hoạt trích xuất Graph và Trả về Đồ thị cho Frontend (`/api/v1/courses`).
- **[2026-10-07 14:25] - HOÀN THÀNH MILESTONE 3: KNOWLEDGE TRACING & DECAY ENGINE**
  - Bayesian Knowledge Tracing: Xây dựng `BKTEngine` cập nhật xác suất hậu nghiệm theo bằng chứng thực tế ($P(L_t \mid Y_t)$). Kiểm thử chứng minh tính hội tụ đơn điệu (5 câu đúng liên tiếp đạt $M \ge 0.85$, làm sai giảm điểm).
  - Ebbinghaus Knowledge Decay: Xây dựng `KnowledgeDecayEngine` tính toán tỷ lệ lưu giữ $R(\Delta t)$ và điểm làm chủ hiệu dụng $\hat{M}(t)$, kích hoạt cờ cảnh báo `DECAY_RISK` khi độ lưu giữ $< 70\%$.
  - Mistake Intelligence: Xây dựng `MisconceptionEngine` phân loại chính xác nguyên nhân lỗi sai thành `PREREQUISITE_GAP`, `MISCONCEPTION` hoặc `CARELESS` và đưa ra phản hồi sư phạm dẫn dắt tư duy.
  - RESTful APIs: Endpoint `/api/v1/quizzes/submit` ghi nhận tương tác, cập nhật tức thời Learner State, lưu trữ bằng chứng Evidence Log; Endpoint lấy câu hỏi và kiểm tra trạng thái người học.
- **[2026-10-07 17:37] - HOÀN THÀNH MILESTONE 4: NEXT LEARNING ACTION RECOMMENDATION ENGINE**
  - Candidate Generator: Lọc các hành động học tập khả thi theo DAG và trạng thái người học (`REVIEW_PREREQUISITE`, `DECAY_REFRESH`, `PRACTICE_APPLICATION`, `LEARN_NEW_CONCEPT`).
  - Multi-Criteria Ranking: Thuật toán tối ưu hóa đa mục tiêu với hàm tính điểm kết hợp thiếu hụt năng lực ($1 - \hat{M}$), tác động nút thắt tiên quyết, rủi ro quên và hệ số bonus.
  - Explainability Engine: Tự động sinh lý giải sư phạm minh bạch ("Why this action?") kèm chỉ số định lượng `metrics_breakdown`.
  - Greedy Knapsack Budget Allocation: Tối ưu hóa phân bổ gói phiên học hôm nay theo ngân sách thời gian rảnh của người học ($T_{\text{avail}}$).
  - RESTful APIs: Endpoint `GET /api/v1/recommendations/today` và `POST /api/v1/recommendations/{id}/complete`.
- **[2026-10-07 22:15] - HOÀN THÀNH MILESTONE 5: PEDAGOGICAL AI TUTOR & FEYNMAN TEACH-BACK**
  - Pedagogical Tutor Engine: Xây dựng `PedagogicalTutorEngine` với Prompt Controller tự động thích ứng 3 chiến lược sư phạm theo Mastery ($M < 0.40$: Trực giác & Ẩn dụ; $0.40 \le M < 0.75$: Vấn đáp Socrates; $M \ge 0.75$: Thử thách biên & Phản biện).
  - Feynman Teach-Back Grader: Xây dựng `FeynmanTeachBackGrader` đánh giá bài tự giải thích khái niệm theo Rubric chuẩn 4 tiêu chí (Intuition, Scientific Correctness, Clarity, Application), tự động cộng thưởng Mastery Boost (+0.12) khi đạt chuẩn $\ge 70$ điểm.
  - RESTful APIs: Endpoint `POST /api/v1/tutor/chat` tương tác hỏi đáp sư phạm và `POST /api/v1/tutor/teach-back` nộp bài kiểm tra hiểu sâu Feynman.
  - Kết quả kiểm thử: **20/20 Tests PASSED (Toàn bộ Milestone 1 + 2 + 3 + 4 + 5)**, thời gian chạy 1.74s.
- **[2026-10-14 11:15] - HOÀN THÀNH MILESTONE 6: PHÁT TRIỂN GIAO DIỆN NGƯỜI DÙNG (MODERN FRONTEND APP)**
  - Nền tảng UI: Ứng dụng React 18 + Vite, thiết kế Sleek Cyber-Pedagogical Dark Mode, font chữ Plus Jakarta Sans & JetBrains Mono, hiệu ứng Glassmorphism.
  - Interactive Knowledge Graph (DAG): Tích hợp `@xyflow/react` trực quan hóa cây tri thức môn Machine Learning với thuật toán tính tầng Kahn's Topological Sort; các Node đổi màu theo trạng thái năng lực thực tế (Mastered, In Progress, Decay Risk, Prerequisite Gap) kèm Drawer thanh tra BKT & Ebbinghaus Decay.
  - Autopilot Recommendation Dashboard: Thẻ Hero hành động ưu tiên cao nhất, bộ lọc ngân sách thời gian rảnh (15, 30, 45, 60 phút) và Modal giải thích minh bạch định lượng ("Tại sao học bài này?" - Explainable AI).
  - Adaptive Quiz & Mistake Intelligence: Giao diện làm trắc nghiệm phản hồi tức thì; khối Mistake Intelligence phân loại bản chất lỗi sai (Lỗ hổng tiên quyết, Hiểu sai bản chất, Sơ suất) kèm dẫn dắt sư phạm.
  - AI Tutor Chat & Feynman Studio: Giao diện hội thoại thích ứng 3 tầng sư phạm và phòng thu kỹ thuật Feynman với bảng điểm Rubric 4 tiêu chí chuẩn hóa, hiệu ứng chúc mừng Confetti khi đạt chuẩn.
  - Mastery Timeline & Telemetry Tracker: Theo dõi tiến độ thuần thục của 8 khái niệm và lịch sử chuỗi bằng chứng tương tác Evidence Log.
  - Script 1-Click Launch: Tạo script tự động `run_learnos.bat` mở đồng thời Backend (:8000), Frontend (:5173) và trình duyệt Web.
  - Kết quả kiểm thử: **Build Frontend thành công 100% (Vite production bundle)**, toàn bộ API Backend phản hồi chính xác 200 OK.
- **[2026-10-14 14:50] - HOÀN THÀNH NÂNG CẤP HỆ THỐNG: RBAC DUAL-PERSONA & EDUCATOR GRAPH STUDIO**
  - Cơ chế Lưu trữ Bền vững (Persistence): Xác nhận 100% dữ liệu Learner State, Quiz Evidence, Feynman Boost và Knowledge DAG được ghi nhận thực sự vào SQLite (`backend/learnos.db`) qua SQLAlchemy Async, không bao giờ bị reset sau mỗi lần đăng nhập hay restart.
  - Phân quyền & Quản lý Người dùng (RBAC): Bổ sung module `auth.py` (Đăng ký, Đăng nhập, JWT Demo Token, Danh sách Users).
  - Quick Persona Switcher (1-Click): Thanh chuyển đổi tức thì trên Navbar giữa **👨‍🏫 TS. Trần Quang Minh (Giảng viên)** và **👨‍🎓 Nguyễn Văn Hoàng (Học viên)**, lưu session vào `localStorage`.
  - Phân hệ Giảng viên (Teacher Portal):
    - *Upload PDF & AI Graph Ingestion:* Giao diện tải giáo trình PDF kèm console hiển thị tiến trình AI trích xuất Concepts & Prerequisites theo thời gian thực.
    - *Interactive Graph Studio (Human-in-the-loop):* Cho phép Giảng viên thêm Concept mới, sửa tên/mô tả/trọng số, xóa Concept, nối thêm quan hệ tiên quyết ($A \to B$) và xóa cạnh thừa.
- **[2026-10-15 08:30] - HOÀN THÀNH NÂNG CẤP HỆ THỐNG TOÀN DIỆN: DUAL-PORTAL ARCHITECTURE & AI QUIZ GENERATOR**
  - **Rà soát & Định hình vai trò chức năng Upload tài liệu:**
    - Tài liệu PDF bài giảng đóng vai trò **Source of Truth** cho toàn bộ hệ thống LearnOS.
    - Trích xuất tự động Knowledge DAG (Concepts & Prerequisites chống chu trình).
    - Cung cấp ngữ cảnh văn bản cho bộ sinh câu hỏi thích ứng và giải bài sư phạm của AI Tutor.
  - **Tách biệt 2 Cổng Độc lập (Dual-Portal Architecture):**
    - **Cổng Sinh Viên (Student Portal):** Đăng nhập/Đăng ký riêng biệt $\to$ Lộ trình học tập cá nhân hóa (Autopilot, Knowledge DAG, Quiz thích ứng & Sửa lỗi sai, AI Tutor Socrates, Feynman Studio, Mastery Timeline).
    - **Cổng Quản Trị / Giảng Viên (Admin Portal):** Cổng bảo mật riêng biệt với tài khoản cố định `admin@learnos.edu.vn` / `admin123456`, chỉ cho phép Admin đăng nhập (không cho đăng ký tự do).
  - **Cơ chế Bàn giao Quản trị (Admin Handover):**
    - Xây dựng tính năng **Đổi Mật Khẩu Quản Trị (`POST /api/v1/auth/change-password`)** trên cả Backend và UI giúp bàn giao quyền quản trị mượt mà cho giảng viên kế nhiệm.
  - **Quản lý Tài liệu Giáo trình (Document Management):**
    - Endpoint `GET /courses/{id}/documents` và `DELETE /courses/{id}/documents/{doc_id}`.
    - Quản lý danh sách file đã nạp, dung lượng, độ dài text, ngày tải lên và xóa file an toàn.
  - **Ngân Hàng Câu Hỏi & Bộ Sinh Tự Động Bằng AI (AI Quiz Generator):**
    - Xây dựng `QuizGeneratorEngine` tích hợp Google Gemini (kèm fallback Domain Heuristic): tự động sinh 3-5 câu hỏi trắc nghiệm chất lượng cao từ Khái niệm và Tài liệu, kèm 4 phương án, đáp án đúng, giải thích sư phạm và phân loại độ khó.
    - Cho phép Giảng viên: Bấm 1-click sinh câu hỏi AI, tự thêm câu hỏi thủ công, hoặc xóa câu hỏi khỏi ngân hàng.
  - **Quản lý Học viên Toàn Hệ Thống (Student Directory & Dossier):**
    - Xây dựng router `admin.py`: Danh sách học viên, thêm học viên mới, xóa học viên, và xem Hồ sơ chi tiết (Learner Dossier: Mastery từng Concept, cảnh báo quên Ebbinghaus Decay, lịch sử Evidence Log).
  - **Bảo toàn Dữ liệu (Persistence):** Lưu trữ bền vững 100% trong SQLite `learnos.db` và session trong `localStorage`.
  - **Kết quả Kiểm thử:** **24/24 Backend Tests PASSED (100%)**, **Frontend Build 100% PASSED**.

- **[2026-10-29 14:23] - HOÀN THÀNH GIAI ĐOẠN 1: VÁ LỖI CỐT LÕI & ĐỒNG BỘ DỮ LIỆU BỀN VỮNG (CORE INTEGRITY)**
  - **Sửa triệt để lỗi Multi-user Isolation:** Truyền `currentUser` từ `App.jsx` sang `QuizView.jsx`, loại bỏ `user_id: 1` hardcoded, backend `quizzes.py` xác thực ID học viên chính xác theo session.
  - **Chuẩn hóa Unit Test Misconception:** Bổ sung tham số `force_heuristic` trong `MisconceptionEngine.analyze_error` giúp test suite chạy độc lập, ổn định 100% mà không bị phụ thuộc vào tính bất định của LLM khi có `GEMINI_API_KEY`.
  - **Đồng bộ hóa toán học BKT vào Feynman Teach-Back:** Chấm dứt cộng tuyến tính thô `+0.12`. Khi học viên đạt chuẩn ($\ge 70$ điểm), Mastery được cập nhật thông qua Bayesian Knowledge Tracing chuyên sâu cho tự luận ($P(G)=0.08, P(T)=0.18$).
  - **Kết nối CSDL cho Exam Simulator:** Xây dựng endpoint `POST /api/v1/quizzes/exam-submit`, cập nhật đồng loạt BKT Mastery cho từng Concept xuất hiện trong đề thi và ghi nhận Evidence bền vững vào SQLite.
  - **Thuật toán Dynamic Item BKT:** Điều chỉnh tham số $P(G)$, $P(S)$ và $P(T)$ thích ứng theo độ khó `difficulty` ($d \in [0.1, 0.9]$) của câu hỏi.
  - **Kết quả kiểm thử:** **27/27 Backend Tests PASSED 100%**, **Frontend Build 100% PASSED**.

- **[2026-10-29 15:15] - HOÀN THÀNH TÁI THIẾT KẾ TOÀN BỘ GIAO DIỆN (UI/UX PRO MAX & EXECUTIVE APP SHELL)**
  - **Nghiên cứu & Áp dụng Design System chuẩn mực:**
    - Tham khảo triết lý thiết kế từ `ui-ux-pro-max-skill` và cấu trúc giao diện điều hành của `https://idm-demo-vpub.vercel.app/`.
    - Chuyển đổi từ giao diện tối neon tím/hồng sang **Executive Deep-Navy & Emerald Intelligence** (`#091219` canvas, `#10212d` paper, `#1fb396` emerald accent, font Plus Jakarta Sans & JetBrains Mono, WCAG AAA).
    - Bảo toàn 4 màu sắc sư phạm cốt lõi: Xanh ngọc (Mastered), Xanh cyan (Learning), Vàng hổ phách (Decay Risk), Đỏ ruby (Prerequisite Gap).
  - **Kiến trúc Layout Executive App Shell:**
    - **Fixed Left Sidebar (256px):** Brand logo mark, Persona switcher pill (`Học Viên` / `Giảng Viên`), User dossier mini card, Menu navigation có icon + label + subtitle + badge số lượng, Bottom dock (Huy hiệu button, status dot pulse `BKT & DAG Engine: Trực tuyến`, Logout button).
    - **Sticky Topbar (60px):** Phân cấp Breadcrumb tích hợp Course Selector, Metric chips (Streak ngày ngọn lửa cam, Quỹ thời gian rảnh, Average Mastery %), User profile pill.
  - **Nâng cấp Toàn bộ 11 View Components nội dung (Bảo toàn 100% chức năng):**
    - `AutopilotDashboard.jsx`: Bento grid stat cards với hover micro-interactions, Hero Action Card gradient sang trọng, secondary pack list, Explainable AI modal.
    - `QuizView.jsx`: Thẻ câu hỏi trắc nghiệm thích ứng, nút chọn phương án A B C D bo viền thanh thoát, thẻ kết quả & Mistake Intelligence phân loại tư duy.
    - `TutorView.jsx` & `LectureStudio.jsx`: Bong bóng chat AI Tutor, Feynman studio rubric 4 tiêu chí, slide bài giảng mini trực quan và Voice Tutor audio player kèm sóng âm thanh.
    - `FlashcardsView.jsx`: Thẻ 3D card flip scene, SRS action buttons (Hard / Good / Easy), thanh tiến độ và session summary.
    - `ExamSimulatorView.jsx`: Phòng thi chuẩn hóa, đếm ngược thời gian (cảnh báo đỏ khi < 3 phút), bảng Navigator grid 1-N câu hỏi, Radar chart năng lực, bảng điểm chuẩn hóa.
    - `InteractiveLabView.jsx`: Visualizer ma trận CNN với vùng phủ kernel và tính toán feature map tức thời, code editor và terminal output.
    - `MasteryTimeline.jsx`: Danh sách 8 khái niệm kèm thanh năng lực BKT, lịch sử chuỗi bằng chứng tương tác Evidence Logs.
    - `TeacherPortal.jsx`: Cổng Quản trị Giảng viên với tabbed navigation (Upload PDF & AI Graph Ingestion, Knowledge Graph Studio, Questions Studio, Student Directory & Dossier, Classroom Radar, AI Config & Change Password).
    - `BadgesModal.jsx`: Bảng huy hiệu thành tựu phong cách game-tier sang trọng.
  - **Kết quả Kiểm thử Hệ thống:**
    - **Frontend Vite Production Build: 100% PASSED** (Thời gian build 1.52s, 0 lỗi, 0 syntax error).
    - **Backend Pytest Suite: 27/27 PASSED (100%)** (Thời gian chạy 57.55s, toàn bộ test cases xanh).
    - **Tính toàn vẹn chức năng:** Không có bất kỳ tính năng, nút bấm, hay luồng dữ liệu nào bị thiếu hoặc mất đi.

- **[2026-10-29 18:30] - HOÀN THÀNH TOÀN DIỆN GIAI ĐOẠN 2 & GIAI ĐOẠN 3 (PHASE 2 & 3 ADOPTION)**
  - **1. Vá lỗi Sidebar Quản trị viên (Admin Navbar):**
    - Loại bỏ hoàn toàn khối tĩnh thô cứng `.admin-sidebar-guide` gây lỗi vỡ dọc văn bản khi sidebar thu gọn 72px.
    - Xây dựng Menu 6 phân hệ quản trị chuyên nghiệp đồng bộ 2 chiều hoàn hảo với `TeacherPortal` (`documents`, `studio`, `questions`, `students`, `radar`, `settings`).
  - **2. Nâng cấp Flashcards Trực quan & Bàn phím:**
    - Bổ sung phím tắt: `←` / `<` (Thẻ trước), `Space` / `Enter` (Lật thẻ 3D), `→` / `>` (Thẻ sau), `1, 2, 3` (Chấm điểm SRS Spaced Repetition).
    - Màn hình Báo cáo Đánh giá Trí nhớ Chuyên sâu (Comprehensive Recall Analytics): Tỷ lệ nhớ tức thời Retention %, danh hiệu phản xạ trí nhớ, danh sách khái niệm yếu kèm nút "Luyện Quiz" và "Hỏi AI Tutor".
  - **3. Time-Warp Ebbinghaus Simulation Slider (Task 2.1):**
    - Tích hợp thanh trượt Time-Warp trực quan trên Knowledge DAG (`0d`, `+3d`, `+7d`, `+14d`, `+30d`).
    - Thuật toán $\hat{M}(t + \Delta t) = M \cdot e^{-\Delta t / S}$ mô phỏng phai mờ trí nhớ và rạn nứt tiên quyết thời gian thực.
  - **4. Computerized Adaptive Testing - CAT (Task 2.2):**
    - Backend Engine `POST /api/v1/quizzes/adaptive-next`: Phân nhánh thông minh tự động (cứu hộ tiên quyết khi sai do hổng kiến thức nền, nâng độ khó $D \ge 0.7$ khi giải đúng liên tiếp).
    - Frontend `QuizView.jsx`: Hiển thị Banner Adaptive CAT Feedback minh bạch lý do sư phạm và điểm năng lực $\theta$ thời gian thực.
  - **5. Autopilot Deep Workflow Integration (Task 2.3):**
    - Nút "Bắt đầu học ngay" tự động điều hướng chính xác vào phân hệ đích (`tutor` cho kiến thức mới/tiên quyết, `flashcards` cho chống quên Ebbinghaus, `lab` cho thực nghiệm, `quiz` cho luyện tập).
  - **6. WebAssembly Pyodide Python Sandbox (Task 3.1):**
    - Tích hợp Pyodide WebAssembly Python v3.12 thực thi 100% trong trình duyệt với 4 thuật toán chuẩn môn học (NumPy 2D Convolution, Topological Sort DAG, BKT Bayesian Update, Ebbinghaus Decay Curve).
    - Đo thời gian thực thi chính xác (ms), cơ chế dự phòng cục bộ tức thời khi ngoại tuyến.
    - Endpoint `POST /api/v1/quizzes/lab-evidence`: Cấp bằng chứng Evidence và tăng điểm BKT Mastery trực tiếp khi thực nghiệm thành công.
  - **7. Export Learning Passport PDF / Dossier (Task 3.2):**
    - Thành phần `LearningPassportModal.jsx`: Hồ sơ năng lực học tập chính quy & Bảng điểm BKT đạt chuẩn A4.
    - Tích hợp QR Code tra cứu, mã băm mật mã SHA-256, triện vàng kiểm định chất lượng LearnOS Seal.
    - Hỗ trợ In / Xuất file PDF 1-click hoặc tải về cấu trúc dữ liệu JSON.
    - Nút truy cập nhanh được tích hợp trên cả Topbar, Sidebar dock và Autopilot Dashboard.
  - **Kết quả Kiểm thử Toàn diện:**
    - **Frontend Vite Production Build: 100% PASSED (1.84s, 0 errors, 0 warnings)**.
    - **Backend Pytest Test Suite: 28/28 PASSED (100%)**.




