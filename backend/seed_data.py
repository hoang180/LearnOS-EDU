import asyncio
from datetime import datetime, timezone, timedelta
from app.core.database import engine, Base, AsyncSessionLocal
from app.models import Course, Concept, ConceptPrerequisite, User, Question, LearnerState, Document
from app.api.v1.endpoints.auth import hash_password


async def init_db():
    print("⏳ Đang tạo các bảng trong cơ sở dữ liệu...")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    print("✅ Các bảng cơ sở dữ liệu đã được tạo thành công.")


async def seed_data():
    await init_db()
    async with AsyncSessionLocal() as db:
        from sqlalchemy import select
        if await db.scalar(select(User.id).limit(1)) or await db.scalar(select(Course.id).limit(1)):
            print("Chỉ nạp demo vào cơ sở dữ liệu trống.")
            return
    print("🌱 Đang nạp dữ liệu mẫu cho môn Machine Learning...")
    
    async with AsyncSessionLocal() as session:
        # 1. Tạo Users mẫu: Quản trị viên (Admin), Giảng viên và Học viên
        admin_user = User(
            email="admin@learnos.edu.vn",
            hashed_password=hash_password("admin123456"),
            full_name="Quản Trị Viên Hệ Thống (Admin)",
            role="admin"
        )
        teacher_minh = User(
            email="teacher@learnos.edu.vn",
            hashed_password=hash_password("teacher123"),
            full_name="TS. Trần Quang Minh (Giảng viên)",
            role="teacher"
        )
        sample_student = User(
            email="student@learnos.edu.vn",
            hashed_password=hash_password("student123"),
            full_name="Nguyễn Văn Hoàng (Sinh viên)",
            role="student"
        )
        student_lan = User(
            email="lan.student@learnos.edu.vn",
            hashed_password=hash_password("student123"),
            full_name="Lê Thị Ngọc Lan (Sinh viên)",
            role="student"
        )
        session.add_all([admin_user, teacher_minh, sample_student, student_lan])
        await session.flush()

        # 2. Tạo Môn học mẫu: Machine Learning
        ml_course = Course(
            title="Nhập môn Học Máy & Khoa học Dữ liệu",
            code="CS-ML-101",
            description="Môn học nền tảng về thuật toán học có giám sát, không giám sát và mạng nơ-ron nhân tạo."
        )
        session.add(ml_course)
        await session.flush()
        from app.models import CourseEnrollment, CourseInstructor
        session.add(CourseInstructor(user_id=teacher_minh.id, course_id=ml_course.id))
        for student in (sample_student, student_lan):
            session.add(CourseEnrollment(course_id=ml_course.id, user_id=student.id))

        # 2.1 Tạo Tài liệu bài giảng mẫu có tệp PDF thật trên đĩa để mở đối chiếu trích dẫn
        sample_pdf_name = "Giao_Trinh_Machine_Learning_Can_Ban_2026.pdf"
        sample_pages_text = [
            "Page 1: Linear Algebra & Matrix Calculus\nVectors, dot products, matrix multiplication, and linear transformations form the backbone of supervised learning models.",
            "Page 2: Calculus, Partial Derivatives & Chain Rule\nPartial derivatives form the gradient vector pointing toward steepest ascent; Chain Rule propagates local derivatives through composite functions.",
            "Page 3: Gradient Descent & Linear Regression\nGradient Descent updates parameters opposite the gradient using learning rate alpha. Linear Regression minimizes mean squared error.",
            "Page 4: Logistic Regression, Neural Networks & Backpropagation\nLogistic Regression maps linear logits via Sigmoid. Artificial Neural Networks apply Backpropagation using Chain Rule to update layer weights."
        ]
        try:
            from io import BytesIO
            from pypdf import PdfWriter
            from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
            from app.services.document_storage import pdf_path

            target_pdf = pdf_path(sample_pdf_name)
            if not target_pdf.exists():
                target_pdf.parent.mkdir(parents=True, exist_ok=True)
                writer = PdfWriter()
                for page_idx, text_block in enumerate(sample_pages_text, start=1):
                    page = writer.add_blank_page(width=595, height=842)
                    font = DictionaryObject({
                        NameObject("/Type"): NameObject("/Font"),
                        NameObject("/Subtype"): NameObject("/Type1"),
                        NameObject("/BaseFont"): NameObject("/Helvetica"),
                    })
                    page[NameObject("/Resources")] = DictionaryObject({
                        NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})
                    })
                    lines = text_block.splitlines()
                    y = 780
                    commands = []
                    for line in lines:
                        safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
                        commands.append(f"BT /F1 12 Tf 48 {y} Td ({safe}) Tj ET")
                        y -= 22
                    stream = DecodedStreamObject()
                    stream.set_data("\n".join(commands).encode("latin-1", errors="ignore"))
                    page[NameObject("/Contents")] = writer._add_object(stream)
                buf = BytesIO()
                writer.write(buf)
                target_pdf.write_bytes(buf.getvalue())
        except Exception:
            pass

        sample_doc = Document(
            course_id=ml_course.id,
            filename=sample_pdf_name,
            file_path=sample_pdf_name,
            extracted_text=(
                "--- Trang 1 ---\n"
                "Đại số tuyến tính (Ma trận & Vector): Phép nhân ma trận, tích vô hướng và biến đổi tuyến tính làm nền tảng biểu diễn dữ liệu học máy.\n"
                "--- Trang 2 ---\n"
                "Giải tích, Đạo hàm riêng và Quy tắc chuỗi (Chain Rule): Vector gradient chỉ hướng tăng mạnh nhất của hàm mất mát; Chain Rule tính đạo hàm hàm hợp qua nhiều lớp.\n"
                "--- Trang 3 ---\n"
                "Giải thuật Gradient Descent & Hồi quy tuyến tính (Linear Regression): Cập nhật tham số ngược hướng gradient với hệ số học learning rate để cực tiểu hóa sai số bình phương.\n"
                "--- Trang 4 ---\n"
                "Hồi quy Logistic, Mạng nơ-ron nhân tạo & Thuật toán Lan truyền ngược (Backpropagation): Hàm Sigmoid tính xác suất phân loại; Backpropagation dùng Chain Rule truyền gradient ngược các tầng."
            ),
            status="completed"
        )
        session.add(sample_doc)
        await session.flush()


        # 3. Tạo các Khái niệm (Concepts)
        c_linalg = Concept(
            course_id=ml_course.id,
            name="Đại số tuyến tính (Ma trận & Vector)",
            slug="linear-algebra",
            description="Các phép toán trên ma trận, vector, tích vô hướng và biến đổi tuyến tính.",
            importance_weight=1.0
        )
        c_calc = Concept(
            course_id=ml_course.id,
            name="Giải tích & Đạo hàm",
            slug="calculus-derivatives",
            description="Khái niệm đạo hàm, đạo hàm riêng (partial derivative) và gradient.",
            importance_weight=1.0
        )
        c_chain_rule = Concept(
            course_id=ml_course.id,
            name="Quy tắc chuỗi (Chain Rule)",
            slug="chain-rule",
            description="Quy tắc tính đạo hàm của hàm hợp đa biến trong vi tích phân.",
            importance_weight=1.2
        )
        c_gradient_descent = Concept(
            course_id=ml_course.id,
            name="Giải thuật Gradient Descent",
            slug="gradient-descent",
            description="Thuật toán tối ưu hóa lặp để tìm điểm cực tiểu của hàm mất mát.",
            importance_weight=1.3
        )
        c_linear_reg = Concept(
            course_id=ml_course.id,
            name="Hồi quy tuyến tính (Linear Regression)",
            slug="linear-regression",
            description="Mô hình dự đoán đầu ra liên tục dựa trên mối quan hệ tuyến tính với các thuộc tính.",
            importance_weight=1.1
        )
        c_logistic_reg = Concept(
            course_id=ml_course.id,
            name="Hồi quy Logistic (Logistic Regression)",
            slug="logistic-regression",
            description="Mô hình phân loại nhị phân sử dụng hàm kích hoạt Sigmoid để tính xác suất.",
            importance_weight=1.2
        )
        c_neural_net = Concept(
            course_id=ml_course.id,
            name="Mạng nơ-ron nhân tạo (Artificial Neural Network)",
            slug="neural-networks",
            description="Kiến trúc nhiều lớp (Multi-layer Perceptron) gồm input, hidden layers và output.",
            importance_weight=1.4
        )
        c_backprop = Concept(
            course_id=ml_course.id,
            name="Thuật toán Lan truyền ngược (Backpropagation)",
            slug="backpropagation",
            description="Cơ chế tính gradient của hàm mất mát theo từng trọng số trong mạng nơ-ron qua Chain Rule.",
            importance_weight=1.5
        )

        all_concepts = [
            c_linalg, c_calc, c_chain_rule, c_gradient_descent,
            c_linear_reg, c_logistic_reg, c_neural_net, c_backprop
        ]
        session.add_all(all_concepts)
        await session.flush()

        # 4. Tạo các Quan hệ Tiên quyết (Prerequisite DAG)
        prerequisites = [
            # Linear Algebra -> Linear Regression
            ConceptPrerequisite(prerequisite_id=c_linalg.id, target_id=c_linear_reg.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=1.0),
            # Calculus -> Gradient Descent
            ConceptPrerequisite(prerequisite_id=c_calc.id, target_id=c_gradient_descent.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=1.0),
            # Calculus -> Chain Rule
            ConceptPrerequisite(prerequisite_id=c_calc.id, target_id=c_chain_rule.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=1.0),
            # Gradient Descent -> Linear Regression
            ConceptPrerequisite(prerequisite_id=c_gradient_descent.id, target_id=c_linear_reg.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=1.0),
            # Linear Regression -> Logistic Regression
            ConceptPrerequisite(prerequisite_id=c_linear_reg.id, target_id=c_logistic_reg.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=0.9),
            # Logistic Regression -> Neural Networks
            ConceptPrerequisite(prerequisite_id=c_logistic_reg.id, target_id=c_neural_net.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=1.0),
            # Chain Rule -> Backpropagation
            ConceptPrerequisite(prerequisite_id=c_chain_rule.id, target_id=c_backprop.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=1.0),
            # Neural Networks -> Backpropagation
            ConceptPrerequisite(prerequisite_id=c_neural_net.id, target_id=c_backprop.id, relationship_type="DIRECT_PREREQUISITE", confidence_score=1.0),
        ]
        session.add_all(prerequisites)

        # 5. Tạo Câu hỏi trắc nghiệm cho tất cả các Concept
        questions = [
            Question(
                concept_id=c_linalg.id,
                question_text="Phép nhân ma trận A (kích thước m x k) và ma trận B (kích thước k x n) sẽ cho kết quả là ma trận có kích thước bao nhiêu?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "m x n"},
                    {"id": "B", "text": "k x k"},
                    {"id": "C", "text": "m x k"},
                    {"id": "D", "text": "n x m"}
                ],
                correct_answer="A",
                explanation="Phép nhân hai ma trận chỉ thực hiện được khi số cột ma trận trước bằng số hàng ma trận sau, kích thước kết quả là số hàng ma trận trước x số cột ma trận sau (m x n).",
                difficulty=0.3
            ),
            Question(
                concept_id=c_calc.id,
                question_text="Đạo hàm riêng (Partial Derivative) của hàm số f(x, y) = x^2 * y theo biến x bằng bao nhiêu?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "2xy"},
                    {"id": "B", "text": "x^2"},
                    {"id": "C", "text": "2x"},
                    {"id": "D", "text": "2xy + x^2"}
                ],
                correct_answer="A",
                explanation="Khi tính đạo hàm riêng theo biến x, ta coi biến y như một hằng số. Do đó d(x^2 * y)/dx = 2x * y = 2xy.",
                difficulty=0.4
            ),
            Question(
                concept_id=c_chain_rule.id,
                question_text="Cho hàm f(x) = g(h(x)). Theo quy tắc chuỗi (Chain Rule), đạo hàm f'(x) bằng gì?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "g'(h(x)) * h'(x)"},
                    {"id": "B", "text": "g'(x) * h'(x)"},
                    {"id": "C", "text": "g'(h'(x))"},
                    {"id": "D", "text": "g(h'(x)) + h(g'(x))"}
                ],
                correct_answer="A",
                explanation="Quy tắc chuỗi phát biểu rằng đạo hàm của hàm hợp bằng đạo hàm hàm ngoài nhân với đạo hàm hàm trong.",
                difficulty=0.4
            ),
            Question(
                concept_id=c_gradient_descent.id,
                question_text="Trong thuật toán Gradient Descent, learning rate (tốc độ học alpha) quá lớn sẽ dẫn đến hiện tượng gì?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Hàm mất mát bị phân kỳ (overshoot) và không hội tụ về điểm cực tiểu"},
                    {"id": "B", "text": "Thuật toán hội tụ quá chậm mất nhiều thời gian"},
                    {"id": "C", "text": "Mô hình bị overfitting ngay lập tức"},
                    {"id": "D", "text": "Gradient luôn bằng 0 ở mọi bước"}
                ],
                correct_answer="A",
                explanation="Learning rate quá lớn làm bước nhảy vượt qua điểm cực tiểu (overshooting), khiến hàm mất mát dao động và phân kỳ.",
                difficulty=0.5
            ),
            Question(
                concept_id=c_linear_reg.id,
                question_text="Hàm mất mát phổ biến nhất được sử dụng trong Hồi quy tuyến tính (Linear Regression) là gì?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Mean Squared Error (MSE - Sai số bình phương trung bình)"},
                    {"id": "B", "text": "Cross-Entropy Loss"},
                    {"id": "C", "text": "Hinge Loss"},
                    {"id": "D", "text": "KL Divergence"}
                ],
                correct_answer="A",
                explanation="Linear Regression dự đoán giá trị liên tục nên MSE là hàm mất mát lồi, dễ tối ưu hóa vi phân tìm nghiệm tối ưu.",
                difficulty=0.4
            ),
            Question(
                concept_id=c_logistic_reg.id,
                question_text="Hàm kích hoạt Sigmoid trong Hồi quy Logistic có tác dụng chính là gì?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Ánh xạ mọi giá trị thực về khoảng xác suất (0, 1)"},
                    {"id": "B", "text": "Tăng tốc độ tính toán ma trận"},
                    {"id": "C", "text": "Loại bỏ hoàn toàn các điểm dữ liệu nhiễu"},
                    {"id": "D", "text": "Chuyển bài toán phi tuyến thành tuyến tính tuyệt đối"}
                ],
                correct_answer="A",
                explanation="Sigmoid(z) = 1 / (1 + e^-z) ép đầu ra về dải (0, 1), phù hợp diễn giải như xác suất xảy ra của lớp 1 trong bài toán phân loại.",
                difficulty=0.5
            ),
            Question(
                concept_id=c_neural_net.id,
                question_text="Tại sao mạng nơ-ron sâu (Deep Neural Network) cần các hàm kích hoạt phi tuyến (Non-linear Activation Functions)?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Nếu không có phi tuyến, mạng nhiều lớp chỉ tương đương với một phép biến đổi tuyến tính đơn lẻ"},
                    {"id": "B", "text": "Để giảm số lượng trọng số cần tối ưu"},
                    {"id": "C", "text": "Để đảm bảo không bao giờ bị hiện tượng Vanishing Gradient"},
                    {"id": "D", "text": "Vì phần cứng GPU chỉ chạy được hàm phi tuyến"}
                ],
                correct_answer="A",
                explanation="Tổ hợp các hàm tuyến tính vẫn chỉ là hàm tuyến tính. Hàm kích hoạt phi tuyến cho phép mạng xấp xỉ các quan hệ phức tạp (Universal Approximation Theorem).",
                difficulty=0.6
            ),
            Question(
                concept_id=c_backprop.id,
                question_text="Trong mạng nơ-ron, tại sao ta cần sử dụng Backpropagation thay vì tính đạo hàm bằng giải tích thông thường từng trọng số?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Vì Backpropagation giúp tái sử dụng đạo hàm đã tính ở các tầng sau qua quy tắc chuỗi, giảm độ phức tạp tính toán"},
                    {"id": "B", "text": "Vì Backpropagation không cần dùng đến đạo hàm"},
                    {"id": "C", "text": "Vì mạng nơ-ron không thể tính đạo hàm bằng hàm số"},
                    {"id": "D", "text": "Vì nó tự động chọn learning rate tốt nhất"}
                ],
                correct_answer="A",
                explanation="Backpropagation dùng Dynamic Programming để lưu trữ và truyền ngược gradient từ output về input, tránh tính toán trùng lặp.",
                difficulty=0.7
            ),
            # --- Bổ sung thêm câu hỏi đa tầng độ khó cho tất cả 8 khái niệm (tổng 24 câu) ---
            Question(
                concept_id=c_linalg.id,
                question_text="Tích vô hướng (Dot Product) của hai vector trực giao (vuông góc nhau) trong không gian Euclid luôn bằng bao nhiêu?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "0"},
                    {"id": "B", "text": "1"},
                    {"id": "C", "text": "-1"},
                    {"id": "D", "text": "Bằng tích độ dài hai vector"}
                ],
                correct_answer="A",
                explanation="Tích vô hướng u·v = |u||v|cos(90°) = 0 khi hai vector vuông góc nhau.",
                difficulty=0.45
            ),
            Question(
                concept_id=c_linalg.id,
                question_text="Trong hồi quy đa biến, ký hiệu X^T * X thường dùng để làm gì trong phương trình chuẩn (Normal Equation)?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Xây dựng ma trận đối xứng khả nghịch (nếu đủ hạng) để tìm nghiệm đóng w = (X^T X)^(-1) X^T y"},
                    {"id": "B", "text": "Chuẩn hóa toàn bộ dữ liệu đầu vào về khoảng [0, 1]"},
                    {"id": "C", "text": "Loại bỏ các thuộc tính bị thiếu dữ liệu"},
                    {"id": "D", "text": "Chuyển đổi bài toán hồi quy sang phân loại nhị phân"}
                ],
                correct_answer="A",
                explanation="Nhân ma trận chuyển vị X^T với X tạo ra ma trận vuông p x p đối xứng, cho phép tính nghiệm giải tích trực tiếp khi số chiều p không quá lớn.",
                difficulty=0.75
            ),
            Question(
                concept_id=c_calc.id,
                question_text="Vector Gradient ∇f(x) tại một điểm khả vi trên bề mặt hàm mất mát chỉ theo hướng nào?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Hướng hàm số f(x) tăng nhanh nhất"},
                    {"id": "B", "text": "Hướng hàm số f(x) giảm nhanh nhất"},
                    {"id": "C", "text": "Hướng song song với đường đồng mức (contour line)"},
                    {"id": "D", "text": "Luôn hướng về gốc tọa độ O"}
                ],
                correct_answer="A",
                explanation="Gradient ∇f(x) luôn chỉ hướng tăng dốc nhất (steepest ascent), vì vậy Gradient Descent phải đi ngược dấu -∇f(x) để giảm hàm mất mát.",
                difficulty=0.5
            ),
            Question(
                concept_id=c_calc.id,
                question_text="Tại một điểm dừng (∇f(x) = 0), điều kiện nào cho thấy đó có thể là điểm yên ngựa (saddle point) thay vì cực tiểu?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Ma trận Hessian có đồng thời giá trị riêng dương và giá trị riêng âm"},
                    {"id": "B", "text": "Mọi giá trị riêng của ma trận Hessian đều dương"},
                    {"id": "C", "text": "Hàm số không liên tục tại điểm đó"},
                    {"id": "D", "text": "Đạo hàm bậc nhất lớn hơn 1"}
                ],
                correct_answer="A",
                explanation="Điểm yên ngựa là cực tiểu theo một số phương nhưng lại là cực đại theo phương khác, phản ánh qua các giá trị riêng trái dấu của Hessian.",
                difficulty=0.8
            ),
            Question(
                concept_id=c_chain_rule.id,
                question_text="Nếu z = 3u^2 và u = 2x + 1, đạo hàm dz/dx theo Chain Rule tại x = 1 là bao nhiêu?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "36"},
                    {"id": "B", "text": "18"},
                    {"id": "C", "text": "12"},
                    {"id": "D", "text": "6"}
                ],
                correct_answer="A",
                explanation="dz/du = 6u và du/dx = 2. Tại x = 1 thì u = 3, nên dz/dx = (6 * 3) * 2 = 36.",
                difficulty=0.6
            ),
            Question(
                concept_id=c_chain_rule.id,
                question_text="Khi một biến x ảnh hưởng đến hàm mất mát L thông qua nhiều nhánh song song (y1 và y2), quy tắc chuỗi tổng quát tính dL/dx như thế nào?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Cộng dồn đạo hàm truyền về từ tất cả các nhánh: (∂L/∂y1)(∂y1/∂x) + (∂L/∂y2)(∂y2/∂x)"},
                    {"id": "B", "text": "Nhân các đạo hàm của hai nhánh lại với nhau"},
                    {"id": "C", "text": "Chỉ lấy nhánh có giá trị tuyệt đối đạo hàm lớn nhất"},
                    {"id": "D", "text": "Lấy trung bình cộng có trọng số ngẫu nhiên"}
                ],
                correct_answer="A",
                explanation="Theo quy tắc chuỗi đa biến (Multivariable Chain Rule), gradient từ các nhánh phân kỳ đều cộng gộp lại tại nút gốc.",
                difficulty=0.75
            ),
            Question(
                concept_id=c_gradient_descent.id,
                question_text="So với Batch Gradient Descent truyền thống, Mini-batch Gradient Descent mang lại ưu điểm thực tế nào?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Tận dụng tính toán song song vector hóa trên GPU và cập nhật trọng số nhanh hơn trên tập dữ liệu lớn"},
                    {"id": "B", "text": "Luôn tìm được cực tiểu toàn cục ngay cả với hàm không lồi"},
                    {"id": "C", "text": "Không cần chọn learning rate"},
                    {"id": "D", "text": "Loại bỏ hoàn toàn phương sai trong quá trình ước lượng gradient"}
                ],
                correct_answer="A",
                explanation="Mini-batch cân bằng giữa tốc độ cập nhật của SGD và tính ổn định/tối ưu hóa phần cứng của Batch GD.",
                difficulty=0.6
            ),
            Question(
                concept_id=c_gradient_descent.id,
                question_text="Khi các đặc trưng đầu vào (features) có thang đo chênh lệch rất lớn (ví dụ: tuổi 0–100 và thu nhập 0–10^9), điều gì xảy ra với Gradient Descent nếu không chuẩn hóa?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Đường đồng mức bị kéo dãn hẹp, khiến quỹ đạo cập nhật dao động zig-zag và hội tụ rất chậm"},
                    {"id": "B", "text": "Thuật toán tự động chuyển sang giải phương trình bậc hai"},
                    {"id": "C", "text": "Hàm mất mát trở nên đối xứng tròn tuyệt đối"},
                    {"id": "D", "text": "Không ảnh hưởng gì đến tốc độ hội tụ"}
                ],
                correct_answer="A",
                explanation="Chuẩn hóa (Feature Scaling) giúp bề mặt hàm mất mát tròn đều hơn, gradient trỏ thẳng hơn về cực tiểu.",
                difficulty=0.75
            ),
            Question(
                concept_id=c_linear_reg.id,
                question_text="Việc thêm thành phần phạt L2 (Ridge Regularization) vào hàm mất mát của Linear Regression nhằm mục đích chính gì?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Thu nhỏ độ lớn các trọng số để giảm phương sai và chống overfitting"},
                    {"id": "B", "text": "Biến mô hình hồi quy thành mạng nơ-ron sâu"},
                    {"id": "C", "text": "Tăng số lượng đặc trưng đầu vào gấp đôi"},
                    {"id": "D", "text": "Làm hệ số chặn (bias) luôn bằng 0"}
                ],
                correct_answer="A",
                explanation="Ridge thêm λ||w||_2^2 để phạt các trọng số quá lớn, ổn định nghiệm khi có đa cộng tuyến và giảm overfitting.",
                difficulty=0.65
            ),
            Question(
                concept_id=c_linear_reg.id,
                question_text="Khi thêm một đặc trưng hoàn toàn nhiễu vào tập huấn luyện Linear Regression (không regularization), chỉ số R-squared trên tập train sẽ thay đổi thế nào?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Không bao giờ giảm (thường tăng nhẹ), dễ gây đánh giá quá lạc quan nếu chỉ nhìn R-squared thường"},
                    {"id": "B", "text": "Luôn giảm mạnh về 0"},
                    {"id": "C", "text": "Chuyển thành số âm trên tập huấn luyện"},
                    {"id": "D", "text": "Giữ nguyên tuyệt đối ở mọi tập dữ liệu"}
                ],
                correct_answer="A",
                explanation="R-squared thường luôn không giảm khi thêm biến; cần dùng Adjusted R-squared hoặc tập validation để kiểm tra hiệu quả thực.",
                difficulty=0.75
            ),
            Question(
                concept_id=c_logistic_reg.id,
                question_text="Vì sao Logistic Regression sử dụng Binary Cross-Entropy (Log Loss) thay vì Mean Squared Error (MSE)?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "MSE kết hợp với Sigmoid tạo ra hàm mất mát không lồi nhiều cực tiểu cục bộ, còn Log Loss là hàm lồi"},
                    {"id": "B", "text": "MSE không tính được cho số thực dương"},
                    {"id": "C", "text": "Log Loss không cần dùng đạo hàm khi tối ưu"},
                    {"id": "D", "text": "MSE chỉ dùng cho dữ liệu dạng ảnh"}
                ],
                correct_answer="A",
                explanation="Binary Cross-Entropy đảm bảo tính lồi theo trọng số w của Logistic Regression và phạt mạnh khi mô hình dự đoán sai với độ tự tin cao.",
                difficulty=0.7
            ),
            Question(
                concept_id=c_logistic_reg.id,
                question_text="Trong bài toán phân loại nhị phân mất cân bằng dữ liệu nặng (99% lớp 0, 1% lớp 1), chỉ số nào phản ánh đúng chất lượng mô hình hơn Accuracy?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Precision, Recall, F1-score hoặc PR-AUC"},
                    {"id": "B", "text": "Chỉ số Accuracy trên tập train"},
                    {"id": "C", "text": "Số epoch huấn luyện"},
                    {"id": "D", "text": "Kích thước bộ nhớ RAM sử dụng"}
                ],
                correct_answer="A",
                explanation="Nếu đoán tất cả là lớp 0, Accuracy vẫn đạt 99% nhưng vô dụng với lớp thiểu số; Precision/Recall/F1 đánh giá trực tiếp khả năng phát hiện lớp hiếm.",
                difficulty=0.55
            ),
            Question(
                concept_id=c_neural_net.id,
                question_text="Hiện tượng 'Dying ReLU' xảy ra trong quá trình huấn luyện mạng nơ-ron khi nào?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Đầu vào trước kích hoạt của nơ-ron luôn âm khiến đầu ra bằng 0 và đạo hàm bằng 0, trọng số không được cập nhật nữa"},
                    {"id": "B", "text": "Khi số lớp ẩn vượt quá 100 tầng"},
                    {"id": "C", "text": "Khi hàm ReLU trả về giá trị lớn hơn 1"},
                    {"id": "D", "text": "Khi sử dụng Batch Normalization ở tầng cuối"}
                ],
                correct_answer="A",
                explanation="Với z < 0, ReLU(z) = 0 và ReLU'(z) = 0, khiến gradient truyền qua nút đó bị triệt tiêu vĩnh viễn; có thể khắc phục bằng Leaky ReLU hoặc giảm learning rate.",
                difficulty=0.75
            ),
            Question(
                concept_id=c_neural_net.id,
                question_text="Kỹ thuật Dropout trong mạng nơ-ron nhân tạo giúp giảm overfitting bằng cơ chế nào?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Tắt ngẫu nhiên một tỷ lệ nơ-ron trong mỗi bước huấn luyện để buộc mạng không phụ thuộc vào tổ hợp cố định"},
                    {"id": "B", "text": "Xóa vĩnh viễn các mẫu dữ liệu nhiễu khỏi tập train"},
                    {"id": "C", "text": "Tăng learning rate lên gấp đôi sau mỗi epoch"},
                    {"id": "D", "text": "Chỉ giữ lại lớp đầu vào và lớp đầu ra"}
                ],
                correct_answer="A",
                explanation="Dropout buộc các nơ-ron học các biểu diễn độc lập, bền vững hơn và hoạt động tương tự trung bình hóa nhiều mạng con (ensemble).",
                difficulty=0.55
            ),
            Question(
                concept_id=c_backprop.id,
                question_text="Nguyên nhân trực tiếp gây ra hiện tượng Vanishing Gradient (tiêu biến gradient) trong mạng nơ-ron rất sâu dùng Sigmoid là gì?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Đạo hàm cực đại của hàm Sigmoid chỉ là 0.25 nên tích nhiều số < 1 qua các tầng giảm lũy thừa về sát 0"},
                    {"id": "B", "text": "Hàm Sigmoid có đạo hàm lớn hơn 1 ở hai đầu mút"},
                    {"id": "C", "text": "Chain Rule chỉ tính được cho tối đa 2 tầng ẩn"},
                    {"id": "D", "text": "Do kích thước batch quá nhỏ"}
                ],
                correct_answer="A",
                explanation="Vì max Sigmoid'(z) = 0.25, khi nhân liên tiếp qua nhiều tầng ở Backpropagation, gradient truyền về các tầng đầu suy giảm theo cấp số nhân.",
                difficulty=0.75
            ),
            Question(
                concept_id=c_backprop.id,
                question_text="Trong pha truyền xuôi (Forward Pass), tại sao mạng cần lưu lại các giá trị kích hoạt trung gian?",
                question_type="MULTIPLE_CHOICE",
                options=[
                    {"id": "A", "text": "Để dùng làm đầu vào tính đạo hàm cục bộ ở từng tầng trong pha lan truyền ngược (Backward Pass)"},
                    {"id": "B", "text": "Để thay thế hoàn toàn bộ dữ liệu kiểm thử"},
                    {"id": "C", "text": "Để nén mô hình xuống kích thước nhỏ hơn"},
                    {"id": "D", "text": "Vì không có giá trị trung gian thì không tính được hàm Sigmoid ở lớp đầu"}
                ],
                correct_answer="A",
                explanation="Gradient cục bộ của trọng số W và hàm kích hoạt ở mỗi tầng đều phụ thuộc vào giá trị kích hoạt tại tầng đó ở bước forward.",
                difficulty=0.65
            )
        ]
        session.add_all(questions)

        # 6. Tạo Trạng thái Người học phong phú (Diverse Learner States)
        from datetime import timedelta
        now = datetime.now(timezone.utc)
        
        # 1) Đại số tuyến tính: Đã vững vàng (M = 0.88)
        state_linalg = LearnerState(
            user_id=sample_student.id,
            concept_id=c_linalg.id,
            mastery_score=0.88,
            stability=10.0,
            repetition_count=4,
            last_studied_at=now - timedelta(days=2)
        )
        # 2) Giải tích: Decay Risk! Đã học nhưng 15 ngày trước chưa ôn, R < 70%
        state_calc = LearnerState(
            user_id=sample_student.id,
            concept_id=c_calc.id,
            mastery_score=0.82,
            stability=3.0,
            repetition_count=2,
            last_studied_at=now - timedelta(days=15)
        )
        # 3) Chain Rule: Prerequisite Gap! Điểm rất thấp (0.22)
        state_chain = LearnerState(
            user_id=sample_student.id,
            concept_id=c_chain_rule.id,
            mastery_score=0.22,
            stability=1.0,
            repetition_count=1,
            last_studied_at=now - timedelta(days=1)
        )
        # 4) Gradient Descent: Đang học tiến bộ (0.64)
        state_gd = LearnerState(
            user_id=sample_student.id,
            concept_id=c_gradient_descent.id,
            mastery_score=0.64,
            stability=2.5,
            repetition_count=2,
            last_studied_at=now - timedelta(days=1)
        )
        # 5) Linear Regression: Khá vững (0.75)
        state_linreg = LearnerState(
            user_id=sample_student.id,
            concept_id=c_linear_reg.id,
            mastery_score=0.75,
            stability=4.0,
            repetition_count=3,
            last_studied_at=now - timedelta(days=3)
        )
        # 6) Backpropagation: Mới bắt đầu tiếp cận (0.29)
        state_backprop = LearnerState(
            user_id=sample_student.id,
            concept_id=c_backprop.id,
            mastery_score=0.29,
            stability=1.0,
            repetition_count=1,
            last_studied_at=now
        )
        # Learner states cho Sinh viên 2: Lê Thị Ngọc Lan
        state_lan_linalg = LearnerState(user_id=student_lan.id, concept_id=c_linalg.id, mastery_score=0.92, stability=8.0, repetition_count=3, last_studied_at=now)
        state_lan_calc = LearnerState(user_id=student_lan.id, concept_id=c_calc.id, mastery_score=0.78, stability=4.0, repetition_count=2, last_studied_at=now)
        state_lan_chain = LearnerState(user_id=student_lan.id, concept_id=c_chain_rule.id, mastery_score=0.85, stability=5.0, repetition_count=3, last_studied_at=now)
        state_lan_gd = LearnerState(user_id=student_lan.id, concept_id=c_gradient_descent.id, mastery_score=0.35, stability=1.0, repetition_count=1, last_studied_at=now - timedelta(days=2))

        session.add_all([
            state_linalg, state_calc, state_chain, state_gd, state_linreg, state_backprop,
            state_lan_linalg, state_lan_calc, state_lan_chain, state_lan_gd
        ])

        await session.commit()
        print("✅ Dữ liệu mẫu môn Machine Learning đã được nạp thành công!")


async def create_staff(email, name, password, role):
    from sqlalchemy import select
    await init_db()
    async with AsyncSessionLocal() as db:
        if await db.scalar(select(User.id).where(User.email == email)):
            raise SystemExit("Email đã được sử dụng.")
        db.add(User(email=email, full_name=name, role=role, hashed_password=hash_password(password)))
        await db.commit()


async def assign_teacher(email, course_code):
    from sqlalchemy import select
    from app.models import CourseInstructor
    await init_db()
    async with AsyncSessionLocal() as db:
        teacher = await db.scalar(select(User).where(User.email == email.lower().strip(), User.role == "teacher"))
        course = await db.scalar(select(Course).where(Course.code == course_code))
        if not teacher or not course:
            raise SystemExit("Kiểm tra email giảng viên và mã học phần.")
        if not await db.get(CourseInstructor, (course.id, teacher.id)):
            db.add(CourseInstructor(course_id=course.id, user_id=teacher.id))
            await db.commit()


if __name__ == "__main__":
    import argparse
    from getpass import getpass
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--seed-demo", action="store_true", help="Nạp tài khoản và khóa học mẫu vào DB trống")
    group.add_argument("--create-admin", metavar="EMAIL", help="Tạo quản trị viên bằng mật khẩu nhập tại máy chủ")
    group.add_argument("--create-teacher", metavar="EMAIL", help="Tạo tài khoản giảng viên")
    group.add_argument("--assign-teacher", nargs=2, metavar=("EMAIL", "COURSE_CODE"), help="Phân công lớp cho giảng viên")
    args = parser.parse_args()
    if args.assign_teacher:
        asyncio.run(assign_teacher(*args.assign_teacher))
    elif args.create_admin or args.create_teacher:
        name = input("Họ tên: ").strip()
        password = getpass("Mật khẩu: ")
        if not name or len(password) < 8 or password != getpass("Nhập lại mật khẩu: "):
            parser.error("Kiểm tra họ tên và hai lần nhập mật khẩu (tối thiểu 8 ký tự).")
        email = (args.create_admin or args.create_teacher).strip().lower()
        asyncio.run(create_staff(email, name, password, "admin" if args.create_admin else "teacher"))
    else:
        asyncio.run(seed_data() if args.seed_demo else init_db())
