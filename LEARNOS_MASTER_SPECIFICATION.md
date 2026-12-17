# LearnOS — AI Learning Operating System
## Bản Đặc Tả Kỹ Thuật Toàn Diện & Quy Trình Phát Triển Phần Mềm (Master Specification & SDLC)

> **Loại hình đề tài:** Khóa luận Tốt nghiệp Đại học / Đồ án Chuyên ngành Khoa học Máy tính & Kỹ thuật Phần mềm  
> **Lĩnh vực nghiên cứu:** EdTech, Knowledge Tracing, Knowledge Graph, Recommendation Systems, Pedagogical LLM  
> **Phiên bản:** 1.0.0 (Master Release Specification)  
> **Trạng thái:** Sẵn sàng thực thi (Ready for Implementation)

---

## MỤC LỤC
1. [TỔNG QUAN VÀ TẦM NHÌN DỰ ÁN](#1-tổng-quan-và-tầm-nhìn-dự-án)
2. [KIẾN TRÚC HỆ THỐNG TỔNG THỂ](#2-kiến-trúc-hệ-thống-tổng-thể)
3. [MÔ HÌNH TOÁN HỌC VÀ CÁC THUẬT TOÁN CỐT LÕI](#3-mô-hình-toán-học-và-các-thuật-toán-cốt-lõi)
4. [THIẾT KẾ CƠ SỞ DỮ LIỆU CHI TIẾT (DATABASE SCHEMA)](#4-thiết-kế-cơ-sở-dữ-liệu-chi-tiết-database-schema)
5. [ĐẶC TẢ API RESTFUL (API CONTRACTS)](#5-đặc-tả-api-restful-api-contracts)
6. [QUY TRÌNH PHÁT TRIỂN & CHECKLIST TỪNG BƯỚC (SDLC TRACKER)](#6-quy-trình-phát-triển--checklist-từng-bước-sdlc-tracker)

---

## 1. TỔNG QUAN VÀ TẦM NHÌN DỰ ÁN

### 1.1. Bối cảnh và Vấn đề (Problem Statement)
Hầu hết các ứng dụng học tập tích hợp AI hiện nay trên thị trường (ChatGPT wrapper, flashcard đơn giản, RAG hỏi đáp tài liệu) đều gặp phải các giới hạn lớn:
- **Stateless (Vô trạng thái):** AI không duy trì được hồ sơ năng lực dài hạn của người học qua thời gian.
- **Thiếu tính Sư phạm (Pedagogical Blindness):** Đưa ra đáp án trực tiếp thay vì dẫn dắt tư duy (Socratic), không phân biệt được người học đang *quên*, *hiểu sai bản chất (misconception)* hay *thiếu kiến thức tiên quyết (prerequisite gap)*.
- **Học tập thụ động:** Người học không biết hôm nay nên bắt đầu từ đâu, phân bổ thời gian học thế nào cho tối ưu.

### 1.2. Giải pháp: LearnOS
**LearnOS** là một **Hệ điều hành Học tập Thông minh (AI Learning Operating System)** lấy người học làm trung tâm, vận hành theo vòng lặp phản hồi khép kín (**Closed-Loop Learning System**):
$$\text{Document} \xrightarrow{\text{Graph Extraction}} \text{Personal Knowledge Graph} \xrightarrow{\text{Assessment}} \text{Evidence} \xrightarrow{\text{Tracing}} \text{Learner Model} \xrightarrow{\text{Optimization}} \text{Next Learning Action}$$

### 1.3. Phân tầng Phạm vi Thực thi (Scope Tiers)

Để đảm bảo vừa có **chiều sâu học thuật xuất sắc** cho Khóa luận Tốt nghiệp, vừa **hoàn thành 100% sản phẩm chạy thực tế không lỗi**, dự án được phân tầng nghiêm ngặt:

#### 🔴 TẦNG CORE — XƯƠNG SỐNG BẮT BUỘC (Thesis Core Loop)
1. **User / Course Management:** Chuẩn hóa với môn học mẫu *Machine Learning*.
2. **Document Ingestion & Content Layer:** Upload Slide/PDF bài giảng, trích xuất nội dung phục vụ RAG.
3. **Knowledge Graph Engine (DAG):** Trích xuất Concept Graph và quan hệ Prerequisite có hướng, hỗ trợ Human-in-the-loop chỉnh sửa.
4. **Personal Learner Model:** Lưu trữ trạng thái năng lực dài hạn của từng người học.
5. **Bayesian Knowledge Tracing (BKT):** Mô hình hóa xác suất làm chủ $M \in [0, 1]$ với các tham số học thuật ($P(L_0), S, G, T$).
6. **Evidence Collection:** Thu thập vết tương tác qua từng câu hỏi làm bằng chứng định lượng.
7. **Mistake Intelligence:** Phân loại nguyên nhân sai (Prerequisite Gap, Misconception, Slip/Careless).
8. **Next Learning Action Recommendation Engine:** Thuật toán tối ưu hóa đa mục tiêu $a^* = \arg\max \text{ExpectedGain}(a \mid S_t)$ kèm giải thích tường minh (**Explainable AI - "Why this action?"**).
9. **Adaptive Pedagogical AI Tutor:** Chatbot gia sư nhận diện trạng thái năng lực để điều chỉnh cách giải thích (Intuition vs Formal vs Socratic).

#### 🟡 TẦNG SUPPORTING / MVP+ (Gia tăng điểm số & Demo ấn tượng)
* **Knowledge Decay Engine (Ebbinghaus):** Mô hình hóa sự suy giảm trí nhớ theo thời gian để tính Effective Mastery $\hat{M}(t)$.
* **Feynman Teach-Back Mode:** Người học tự giải thích khái niệm, AI chấm điểm theo rubric đa chiều.
* **Mastery Timeline & Visual Radar:** Trực quan hóa tiến trình tiến bộ $0.32 \rightarrow 0.57 \rightarrow 0.71$ sau từng Evidence.
* **Today's Autopilot Plan:** Gợi ý lộ trình phiên học 45–60 phút tự động tối ưu theo quỹ thời gian rảnh.

#### 🟢 TẦNG FUTURE WORK (Dành cho phần Thảo luận & Hướng phát triển trong Báo cáo)
* Lecture Companion (Speech-to-Text, Audio/Video xử lý tự động).
* Teacher Dashboard & Classroom-Level Learning Analytics.
* Multi-subject Longitudinal Learning Passport (Hệ thống sẵn sàng mở rộng ở tầng Schema nhưng không triển khai UI ở thesis).
* Deep Knowledge Tracing (DKT) & Reinforcement Learning (RL) (Cần tập dữ liệu tương tác quy mô lớn).

---

## 2. KIẾN TRÚC HỆ THỐNG TỔNG THỂ

### 2.1. Sơ đồ Kiến trúc Đa tầng (High-Level Architecture)

```mermaid
graph TD
    subgraph Client ["Presentation Layer (Next.js / React)"]
        UI_Dash["Learning Autopilot Dashboard"]
        UI_Graph["Interactive Knowledge Graph (React Flow)"]
        UI_Quiz["Adaptive Assessment & Evidence View"]
        UI_Tutor["Pedagogical Tutor & Feynman Teach-Back"]
    end

    subgraph API_Gateway ["API Gateway & Controller (FastAPI)"]
        Router["RESTful Endpoints / SSE Stream"]
        AuthMiddleware["JWT Authentication & Session"]
    end

    subgraph Core_Engines ["Learning Intelligence Layer (Python Core)"]
        KGE["Knowledge Graph Engine (NetworkX)"]
        KTE["Knowledge Tracing & Decay Engine (BKT + Ebbinghaus)"]
        MIE["Mistake & Misconception Intelligence"]
        REC["Next Learning Action Recommendation Engine"]
        TUT["Pedagogical Tutor Orchestrator"]
    end

    subgraph Data_Layer ["Persistence & External Services"]
        PG[(PostgreSQL - Structured & Graph Schema)]
        VecDB[(pgvector / Qdrant - Document Embeddings)]
        LLM_Service["LLM Provider (Gemini 1.5/2.0 Flash)"]
    end

    Client --> Router
    Router --> AuthMiddleware
    AuthMiddleware --> Core_Engines
    Core_Engines --> PG
    Core_Engines --> VecDB
    Core_Engines --> LLM_Service
```

### 2.2. Tech Stack Chi tiết
- **Backend:** `Python 3.12`, `FastAPI`, `Pydantic v2`, `SQLAlchemy v2`, `NetworkX`, `Google GenAI SDK (Gemini)`.
- **Database:** `PostgreSQL 16` (hoặc `SQLite 3` hỗ trợ phát triển local linh hoạt) + `pgvector`.
- **Frontend:** `Next.js 14 / React 18`, `TypeScript`, `TailwindCSS`, `@xyflow/react` (React Flow cho đồ thị), `Lucide React`, `Framer Motion`.
- **Testing Tools:** `pytest`, `pytest-asyncio`, `httpx`, `vitest` / `playwright`.

---

## 3. MÔ HÌNH TOÁN HỌC VÀ CÁC THUẬT TOÁN CỐT LÕI

### 3.1. Mô hình Đồ thị Tri thức (Knowledge Graph - DAG)
Một môn học được mô hình hóa thành một đồ thị có hướng không chu trình (**Directed Acyclic Graph - DAG**):
$$G = (V, E)$$
- $V = \{c_1, c_2, \dots, c_n\}$: Tập hợp các khái niệm (Concepts).
- $E = \{(c_i, c_j) \mid c_i \text{ là điều kiện tiên quyết (prerequisite) của } c_j\}$: Quan hệ phụ thuộc.

### 3.2. Mô hình Người học & Cập nhật Trạng thái (Knowledge Tracing)
Với mỗi học viên $u$ và khái niệm $c \in V$:
- **Mastery Score:** $M_t(u, c) \in [0, 1]$ là xác suất học viên đã làm chủ khái niệm $c$ tại thời điểm $t$.
- **Cập nhật theo bằng chứng (Evidence-Based Bayesian Update):**
  Khi học viên làm câu hỏi tương tác với kết quả $Y_t \in \{0, 1\}$ (Sai / Đúng):
  
  $$\text{Nếu } Y_t = 1 \text{ (Đúng)}: \quad P(L_t \mid Y_t=1) = \frac{M_{t-1} \cdot (1 - S)}{M_{t-1} \cdot (1 - S) + (1 - M_{t-1}) \cdot G}$$
  
  $$\text{Nếu } Y_t = 0 \text{ (Sai)}: \quad P(L_t \mid Y_t=0) = \frac{M_{t-1} \cdot S}{M_{t-1} \cdot S + (1 - M_{t-1}) \cdot (1 - G)}$$
  
  *Trong đó:*
  - $S$: Xác suất bất cẩn làm sai dù đã biết (Slip probability, mặc định $\approx 0.1$).
  - $G$: Xác suất đoán mò trúng dù chưa biết (Guess probability, mặc định $\approx 0.25$ với trắc nghiệm 4 đáp án).
  
  Sau đó tính xác suất chuyển đổi sang trạng thái làm chủ sau hoạt động học tập (Transition $T$):
  $$M_t = P(L_t \mid Y_t) + (1 - P(L_t \mid Y_t)) \cdot T$$

### 3.3. Mô hình Suy giảm Trí nhớ theo Thời gian (Knowledge Decay Engine)
Theo quy luật quên lãng của Ebbinghaus, nếu không được ôn tập, độ lưu giữ kiến thức $R(t)$ tại thời điểm trôi qua $\Delta t$ ngày kể từ lần ôn gần nhất:
$$R(\Delta t) = \exp\left( - \frac{\Delta t}{S_c \cdot (1 + \alpha \cdot \text{repetition\_count})} \right)$$
- $S_c$: Độ ổn định (Stability) của kiến thức.
- **Trạng thái thực tế khi đánh giá (Effective Mastery):**
  $$\hat{M}(t) = M_{\text{last}} \cdot R(\Delta t)$$

### 3.4. Mô hình Tối ưu Hóa Gợi ý Hành động Học tập (Next Learning Action)
Mục tiêu là chọn hành động học tập $a^* \in A$ (Ôn tập kiến thức cũ, củng cố tiên quyết, làm bài tập mới, teach-back) sao cho tối đa hóa **Lợi ích Học tập Kỳ vọng (Expected Learning Gain)**:

$$a^* = \arg\max_{a \in A} \text{ExpectedGain}(a \mid S_t)$$
$$\text{Thỏa mãn: } \text{Duration}(a) \le T_{\text{available}}, \quad \text{Prerequisites}(a) \ge \text{Threshold}$$

**Hàm tính điểm ưu tiên (Priority Score):**
$$\text{Score}(c, a) = w_1 \cdot (1 - \hat{M}(c)) + w_2 \cdot \text{IsPrerequisiteGap}(c) + w_3 \cdot \text{DecayRisk}(c) + w_4 \cdot \text{Importance}(c)$$

---

## 4. THIẾT KẾ CƠ SỞ DỮ LIỆU CHI TIẾT (DATABASE SCHEMA)

```sql
-- 1. Bảng Khóa học / Môn học
CREATE TABLE courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(255) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Bảng Tài liệu học tập (Slide / PDF)
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    filename VARCHAR(255) NOT NULL,
    file_path TEXT NOT NULL,
    extracted_text TEXT,
    status VARCHAR(50) DEFAULT 'uploaded', -- 'uploaded', 'processing', 'completed', 'error'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Bảng Khái niệm (Concepts trong Knowledge Graph)
CREATE TABLE concepts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    importance_weight FLOAT DEFAULT 1.0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_course_concept_slug UNIQUE (course_id, slug)
);

-- 4. Bảng Quan hệ Tiên quyết (Prerequisite Edges)
CREATE TABLE concept_prerequisites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prerequisite_id UUID REFERENCES concepts(id) ON DELETE CASCADE,
    target_id UUID REFERENCES concepts(id) ON DELETE CASCADE,
    relationship_type VARCHAR(50) DEFAULT 'DIRECT_PREREQUISITE',
    confidence_score FLOAT DEFAULT 1.0,
    CONSTRAINT unique_edge UNIQUE (prerequisite_id, target_id)
);

-- 5. Bảng Người dùng
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'student',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Bảng Trạng thái Người học (Learner State)
CREATE TABLE learner_states (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    concept_id UUID REFERENCES concepts(id) ON DELETE CASCADE,
    mastery_score FLOAT DEFAULT 0.0,      -- P(L_t)
    stability FLOAT DEFAULT 1.0,          -- Độ bền trí nhớ
    repetition_count INT DEFAULT 0,
    last_studied_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_concept_state UNIQUE (user_id, concept_id)
);

-- 7. Bảng Câu hỏi Đánh giá (Quizzes / Questions)
CREATE TABLE questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    concept_id UUID REFERENCES concepts(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    question_type VARCHAR(50) DEFAULT 'MULTIPLE_CHOICE', -- 'MULTIPLE_CHOICE', 'TEACH_BACK'
    options JSONB,                        -- Mảng 4 lựa chọn đối với trắc nghiệm
    correct_answer TEXT NOT NULL,
    explanation TEXT NOT NULL,
    difficulty FLOAT DEFAULT 0.5,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. Bảng Bằng chứng Học tập (Learning Evidences)
CREATE TABLE evidences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    concept_id UUID REFERENCES concepts(id) ON DELETE CASCADE,
    question_id UUID REFERENCES questions(id) ON DELETE SET NULL,
    is_correct BOOLEAN NOT NULL,
    user_response TEXT,
    response_time_seconds INT,
    error_type VARCHAR(50),               -- 'NONE', 'PREREQUISITE_GAP', 'MISCONCEPTION', 'CARELESS'
    ai_feedback TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 9. Bảng Kế hoạch Học tập Đề xuất (Next Action Recommendations)
CREATE TABLE recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    action_type VARCHAR(50) NOT NULL,     -- 'REVIEW_PREREQUISITE', 'PRACTICE_QUIZ', 'DECAY_REFRESH', 'TEACH_BACK'
    concept_id UUID REFERENCES concepts(id) ON DELETE CASCADE,
    priority_score FLOAT NOT NULL,
    estimated_duration_minutes INT NOT NULL,
    reason TEXT NOT NULL,
    is_completed BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

---

## 5. ĐẶC TẢ API RESTFUL (API CONTRACTS)

### 5.1. Authentication & System
- `POST /api/v1/auth/register` $\rightarrow$ Đăng ký tài khoản học viên.
- `POST /api/v1/auth/login` $\rightarrow$ Đăng nhập & trả về JWT Token.
- `GET /api/v1/auth/me` $\rightarrow$ Lấy thông tin user hiện tại.

### 5.2. Course & Knowledge Graph
- `GET /api/v1/courses` $\rightarrow$ Danh sách khóa học.
- `POST /api/v1/courses` $\rightarrow$ Tạo khóa học mới.
- `POST /api/v1/courses/{course_id}/upload` $\rightarrow$ Upload tài liệu PDF/Slide bài giảng.
- `POST /api/v1/courses/{course_id}/extract-graph` $\rightarrow$ Kích hoạt LLM trích xuất Concepts & Prerequisites.
- `GET /api/v1/courses/{course_id}/graph` $\rightarrow$ Lấy toàn bộ cây Knowledge Graph (Nodes, Edges, Mastery của User hiện tại).
- `PUT /api/v1/courses/{course_id}/concepts/{concept_id}` $\rightarrow$ Chỉnh sửa thủ công thông tin Concept (Human-in-the-loop).
- `POST /api/v1/courses/{course_id}/prerequisites` $\rightarrow$ Thêm/xóa quan hệ tiên quyết thủ công.

### 5.3. Assessment & Evidence
- `GET /api/v1/concepts/{concept_id}/quiz` $\rightarrow$ Sinh hoặc lấy câu hỏi đánh giá theo concept.
- `POST /api/v1/quizzes/submit` $\rightarrow$ Nộp bài giải, lưu Evidence, phân loại lỗi bằng AI, tự động cập nhật Mastery theo BKT.
- `GET /api/v1/users/me/evidences?concept_id={id}` $\rightarrow$ Lịch sử bằng chứng của người học đối với concept đó.

### 5.4. Recommendation Engine (Learning Autopilot)
- `GET /api/v1/recommendations/today?course_id={id}&time_available_minutes={t}`  
  $\rightarrow$ Trả về **Today's Autopilot Session** gồm danh sách 3-5 hành động học tập được xếp hạng ưu tiên kèm lý do minh bạch (Evidence-based explanation).
- `POST /api/v1/recommendations/{id}/complete` $\rightarrow$ Đánh dấu hoàn thành một learning action.

### 5.5. Context-Aware Pedagogical Tutor & Teach-Back
- `POST /api/v1/tutor/chat` $\rightarrow$ Chat với Gia sư AI có ngữ cảnh sư phạm (truyền concept, mastery hiện tại, prerequisite gap để AI chọn phương pháp gợi mở).
- `POST /api/v1/tutor/teach-back` $\rightarrow$ Học viên nộp bài giải thích khái niệm (kỹ thuật Feynman), AI chấm điểm đa tiêu chí: *Intuition, Correctness, Analogy, Application*.

---

## 6. QUY TRÌNH PHÁT TRIỂN & CHECKLIST TỪNG BƯỚC (SDLC TRACKER)

> **Nguyên tắc thực thi nghiêm ngặt:**  
> 1. Triển khai tuần tự theo từng Milestone và Task nhỏ.  
> 2. Mỗi Task hoàn thành phải đi kèm **Unit Test / Integration Script kiểm thử độc lập**.  
> 3. Chỉ đánh dấu `[x]` khi và chỉ khi kết quả test thành công 100%.  

```
================================================================================
                    TIẾN ĐỘ THỰC HIỆN DỰ ÁN (SDLC CHECKLIST)
================================================================================

[x] MILESTONE 1: KHỞI TẠO CẤU TRÚC DỰ ÁN & DATABASE FOUNDATION
    [x] 1.1 Khởi tạo Project Workspace (Backend FastAPI & Cấu trúc thư mục chuẩn)
    [x] 1.2 Cấu hình Database Engine (SQLAlchemy models cho toàn bộ Schema)
    [x] 1.3 Triển khai hệ thống Migration & Script tạo dữ liệu khởi tạo (Seed script)
    [x] 1.4 Viết Unit Test kiểm thử kết nối DB và tính toàn vẹn của Schema (Pass 100%)

[x] MILESTONE 2: PIPELINE TRÍCH XUẤT KNOWLEDGE GRAPH TỪ TÀI LIỆU (AI ENGINE 1)
    [x] 2.1 Xây dựng Module trích xuất văn bản từ tài liệu PDF/Slide (PDF Parser)
    [x] 2.2 Xây dựng AI Prompt Engine & Pydantic Schema để trích xuất Concepts & Prerequisites
    [x] 2.3 Xây dựng Graph Validator (Kiểm tra chu trình DAG, chuẩn hóa các Node)
    [x] 2.4 Viết API Upload tài liệu & Kích hoạt trích xuất Graph
    [x] 2.5 Viết Script Test trích xuất thử nghiệm trên 1 slide Machine Learning mẫu

[x] MILESTONE 3: KNOWLEDGE TRACING & DECAY ENGINE (AI ENGINE 2)
    [x] 3.1 Xây dựng lớp thuật toán Bayesian Knowledge Tracing (BKT Updater)
    [x] 3.2 Xây dựng thuật toán suy giảm kiến thức Ebbinghaus Forgetting Curve
    [x] 3.3 Xây dựng API ghi nhận Evidence và cập nhật tức thời điểm Mastery
    [x] 3.4 Xây dựng AI Misconception Classifier (Phân tích nguyên nhân làm sai)
    [x] 3.5 Viết Bộ Test tự động kiểm thử tính hội tụ của Mastery sau chuỗi Đúng/Sai

[x] MILESTONE 4: NEXT LEARNING ACTION RECOMMENDATION ENGINE (AI ENGINE 3)
    [x] 4.1 Xây dựng Candidate Generator (Lọc các hành động học tập khả thi theo DAG prerequisite)
    [x] 4.2 Xây dựng Thuật toán Ranking & Multi-Criteria Scoring Function (Mastery Deficit, Decay, Prerequisite Gap)
    [x] 4.3 Xây dựng Explainability Engine (Sinh lý giải định lượng "Why this action?" kèm bằng chứng liên quan)
    [x] 4.4 Xây dựng Endpoint API "Today's Autopilot Plan" tối ưu theo thời gian rảnh
    [x] 4.5 Viết Unit Test kiểm thử logic đề xuất (Đảm bảo gợi ý tiên quyết trước khi học nâng cao)

[x] MILESTONE 5: PEDAGOGICAL AI TUTOR & FEYNMAN TEACH-BACK (AI ENGINE 4)
    [x] 5.1 Xây dựng Prompt Controller truyền ngữ cảnh Learner State vào AI Tutor
    [x] 5.2 Xây dựng Module Feynman Teach-Back Grader (Chấm điểm lời giải thích của người học theo rubric)
    [x] 5.3 Xây dựng API Chat Tutor và API Chấm Teach-Back
    [x] 5.4 Viết Integration Test kiểm thử tương tác hỏi đáp của Tutor

[ ] MILESTONE 6: PHÁT TRIỂN GIAO DIỆN NGƯỜI DÙNG (MODERN FRONTEND APP)
    [ ] 6.1 Khởi tạo ứng dụng Next.js/React với giao diện hiện đại (Modern Sleek UI)
    [ ] 6.2 Xây dựng Interactive Knowledge Graph Viewer (Đổi màu theo Mastery, hiển thị Prerequisite Gap và Decay Risk)
    [ ] 6.3 Xây dựng Autopilot Dashboard với khối "Recommended Next Action" kèm nút xem "Why?" (Explainable Modal)
    [ ] 6.4 Xây dựng Mastery Timeline Component (Trực quan hóa đồ thị tăng/giảm Mastery của từng Concept theo thời gian)
    [ ] 6.5 Xây dựng Giao diện Làm Quiz & Phân tích lỗi sai (Mistake Intelligence View)
    [ ] 6.6 Xây dựng Giao diện AI Tutor Chat & Feynman Teach-Back Simulator
    [ ] 6.7 Kết nối toàn diện Frontend với Backend APIs

[ ] MILESTONE 7: TỔNG KIỂM THỬ END-TO-END & CHUẨN BỊ BÁO CÁO TỐT NGHIỆP
    [ ] 7.1 Chạy Test toàn trình End-to-End từ Upload PDF -> Học -> Trắc nghiệm -> Cập nhật Graph
    [ ] 7.2 Đóng gói dự án (Docker Compose & Cấu hình 1-Click Run cho buổi bảo vệ)
    [ ] 7.3 Xuất tài liệu tóm tắt thuật toán & số liệu đánh giá để đưa vào Luận văn Tốt nghiệp
================================================================================
```

---

## 7. QUY CHUẨN VẬN HÀNH VÀ BẢO ĐẢM CHẤT LƯỢNG

1. **Tính độc lập & Tự động (Deterministic Quality):** Mọi công thức tính điểm (Mastery, Decay, Recommendation Score) đều được viết dưới dạng pure function có test case rõ ràng, không phụ thuộc vào may rủi của LLM.
2. **Khả năng chịu lỗi (Graceful Degradation):** Khi mất kết nối Internet hoặc hết quota API LLM, hệ thống tự động fallback về câu hỏi có sẵn trong ngân hàng dữ liệu và quy tắc Heuristic có sẵn mà không làm crash ứng dụng.
3. **Minh bạch học thuật (Explainability):** Mọi quyết định AI đưa ra đều truy vết được nguồn gốc bằng chứng: *"Tại sao hệ thống bảo tôi yếu Backpropagation? $\rightarrow$ Vì trong Quiz 1 sai câu 3 (misconception về chain rule) và 5 ngày chưa ôn lại."*
