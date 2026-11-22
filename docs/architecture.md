# Kiến trúc tổng thể Em Xinh House

Ngày ghi nhận: 22/11/2026.

Trạng thái: đề xuất kiến trúc từ cuộc trao đổi với chủ dự án; chưa phải xác nhận đã triển khai hoặc kiểm chứng trên môi trường thật.

## 1. Mục tiêu và ưu tiên

Xây dựng ứng dụng quản lý kinh doanh quần áo của gia đình, hỗ trợ online và offline trên web, desktop và iPhone. Dự án phục vụ vận hành thật; mục tiêu học Rust không còn chi phối phạm vi.

Ưu tiên: tính đúng của tiền và hàng, khả năng đối soát và khôi phục, sau đó mới đến tiện ích và tốc độ triển khai. Không cam kết phần mềm tuyệt đối không lỗi; phải có cơ chế ngăn, phát hiện, truy vết và xử lý sai lệch.

## 2. Bối cảnh đã xác nhận

- Gia đình chưa đăng ký hộ kinh doanh; hiện có mã số thuế cá nhân. Nghĩa vụ đăng ký, thuế và chứng từ cần xác minh riêng trước vận hành.
- Dự kiến bán Shopee và TikTok Shop, đồng thời phải hỗ trợ bán tại nhà. Shopee đặt trước là luồng online đang được làm rõ; thời điểm triển khai TikTok chưa chốt.
- Chủ động mua theo đợt để dự trữ; với đơn khách đặt trước, mua hàng sau khi nhận đơn.
- Tự đặt Taobao/1688, không qua dịch vụ mua hộ.
- Thanh toán VISA trực tiếp hoặc qua Alipay. Không mặc định Alipay luôn có tỷ giá tốt hơn.
- Hàng giao về nhà tại Việt Nam, dự kiến 12–15 ngày; đây là ước tính, chưa phải cam kết giao hàng.
- Taobao tính phí vận chuyển theo luồng mua thực tế. Với 1688, cân nặng và phí ship được báo, thu trước khi hàng về.
- Chưa xác định mỗi khoản phí vận chuyển áp dụng cho một đơn hay kiện gom nhiều đơn.

## 3. Phạm vi và giả định

Phạm vi bắt buộc: mua hàng, nhận hàng, kho, bán online/offline, đặt trước, đổi trả, tiền và đối soát, báo cáo, phân quyền và lịch sử thao tác.

Giả định để lập kế hoạch: một cửa hàng, một kho; giao dịch cần mạng để xác nhận; nhập liệu thủ công có kiểm soát trước khi tích hợp sàn. Các giả định này chưa được chủ dự án xác nhận.

Chưa đưa vào phạm vi đầu: nhiều chi nhánh, lương/chấm công, tích điểm, dự báo AI, chỉnh sửa offline rồi tự hợp nhất, tự động khai thuế, thay thế toàn bộ công cụ của sàn. Markdown/code/LaTeX thuộc ý tưởng todo cũ và không còn trong phạm vi.

## 4. Kiến trúc đề xuất

```mermaid
flowchart TB
    Web[Angular trên web] --> API
    Desktop[Angular trong Tauri desktop] --> API
    Mobile[Angular trong Tauri iPhone] --> API
    API[Backend Rust / Axum] --> DB[(PostgreSQL)]
    API --> Files[Lưu chứng từ và ảnh]
    DB --> Backup[Sao lưu và khôi phục]
    Import[Nhập liệu và báo cáo sàn] --> API
    Integration[API sàn - giai đoạn sau] --> API
```

- Angular + TypeScript: giao diện, form, trạng thái tải/lỗi và bố cục theo thiết bị.
- Rust + Axum: API, xác thực, phân quyền, kiểm tra dữ liệu, nghiệp vụ và tính toán.
- SQLx + PostgreSQL: truy vấn, migration, transaction và ràng buộc dữ liệu.
- Tauri: đóng gói desktop/iPhone và tích hợp thiết bị khi cần. Không nhân bản logic tính tiền ở Tauri.
- Một backend chia module theo nghiệp vụ; chưa dùng microservices, Redis, Kafka hoặc Kubernetes.
- Giao diện dùng chung nhưng cần tối ưu riêng cho desktop và iPhone.
- Lưu trữ file, xác thực, hosting và cách phân phối iPhone chưa chọn nhà cung cấp/cơ chế cụ thể.

## 5. Module nghiệp vụ

| Module | Trách nhiệm |
| --- | --- |
| Hàng hóa | Mẫu, màu, size, SKU nội bộ, liên kết biến thể trên sàn |
| Mua hàng | Đơn mua, nhu cầu mua, thanh toán và theo dõi hàng về |
| Nhận hàng và chi phí | Kiểm nhận, thiếu/sai/lỗi, chi phí và phân bổ |
| Kho | Nhập/xuất, giữ hàng, kiểm kê và điều chỉnh |
| Bán hàng | Online/offline, hàng sẵn/đặt trước, phân bổ nguồn đáp ứng |
| Đổi trả | Nhận hàng trả, đổi hàng, hoàn tiền và tham chiếu giao dịch gốc |
| Tiền và đối soát | Thu/chi, phí, khoản khấu trừ, quyết toán sàn, tiền ngân hàng |
| Báo cáo | Doanh thu, tồn, chi phí, lãi tạm tính/đã chốt, chênh lệch |
| Quản trị | Người dùng, quyền, lịch sử thao tác, import, sao lưu |

Đây là các module trong một ứng dụng, không phải các dịch vụ độc lập.

## 6. Quy tắc dữ liệu bắt buộc

### Tiền và chi phí

- Không dùng số thực dấu phẩy động để tính tiền. Chốt độ chính xác, tỷ giá, cách làm tròn trước triển khai.
- Backend kiểm tra và tính tổng; không tin tổng tiền từ client.
- Giữ số tiền gốc, đồng tiền, khoản VND thực tế, phí và chứng từ. Không cộng lại phí đã nằm trong khoản ghi nhận.
- Khoản thẻ chờ xử lý là tạm tính; ghi nhận số chính thức và lịch sử thay đổi khi có.
- Giữ lịch sử giá, giảm giá, tỷ giá và phí của giao dịch. Thay bảng giá không làm đổi đơn cũ.
- Chi phí phân bổ phải cộng đúng về tổng cần phân bổ, kể cả phần dư làm tròn.
- Phương pháp giá vốn và cách phân bổ chi phí chưa chốt. Không tự giả định trọng lượng từng món.
- Giá vốn và lợi nhuận phải phân biệt tạm tính với đã chốt. Hoàn tiền là giao dịch riêng.

### Hàng và đơn đặt trước

- Tách hàng thực ở kho, hàng lỗi, hàng giữ cho đơn, hàng đang mua/đang về và nhu cầu chưa có nguồn đáp ứng.
- Đặt mua hoặc trả tiền không làm tăng tồn; nhận và kiểm hàng mới ghi nhận số lượng tương ứng.
- Liên kết dòng mua với dòng bán và số lượng phân bổ; hỗ trợ gom mua nhiều đơn khách, nhận nhiều lần.
- Khách hủy không tự hủy đơn mua hoặc tạo hoàn tiền nhà cung cấp.
- Hàng đã phân bổ không được bán tiếp cho người khác. Giải phóng phân bổ phải có nghiệp vụ rõ ràng.
- Hoàn tiền cho khách không tự tăng tồn; phải xác nhận hàng thực nhận và tình trạng.
- Lưu hạn bàn giao sàn riêng với ngày dự kiến hàng về. Không mặc định 12–15 ngày phù hợp với chính sách Shopee.

### Giao dịch và truy vết

- Những thay đổi phải nhất quán được xử lý trong cùng transaction database.
- Chống ghi trùng khi gửi lại request hoặc import lại báo cáo; khóa nhận diện phải xét cả kênh và gian hàng.
- Kiểm soát cạnh tranh khi nhiều người sử dụng cùng tồn hoặc sửa cùng chứng từ.
- Chứng từ xác nhận không được sửa/xóa âm thầm; dùng điều chỉnh/đảo phù hợp và giữ dấu vết.
- Tách trạng thái đơn, giao hàng, hậu mãi, thanh toán và quyết toán.
- Phân biệt doanh thu, tiền sàn quyết toán, tiền về ngân hàng, phí và thuế khấu trừ theo báo cáo.
- Truy ngược số tổng trên báo cáo về giao dịch nguồn; áp dụng quyền ở backend.
- Không lưu số thẻ đầy đủ hoặc mã bảo mật thẻ.

## 7. Tích hợp và vận hành

Đề xuất tiến từ nhập thủ công đến nhập file thực tế, rồi API sau khi xác minh quyền và điều kiện tài khoản. Chưa cam kết tự đồng bộ đơn/tồn Shopee trong bản đầu. Khi chưa tích hợp, phải có quy trình cập nhật lượng bán trên sàn để hạn chế bán vượt tồn.

Ưu tiên dịch vụ miễn phí nhưng chưa chốt nhà cung cấp. Không dùng giới hạn chi phí để bỏ sao lưu, giám sát hoặc khôi phục. Cần xác định mức mất dữ liệu và thời gian khôi phục chấp nhận được trước vận hành. Thử phục hồi backup trước khi phát hành; export đơn thuần không thay thế toàn bộ backup.

Khi kết nối lỗi hoặc kết quả xác nhận chưa rõ, client không tự báo thành công hoặc tạo giao dịch mới để thử lại. Cần tra cứu kết quả qua định danh yêu cầu.

## 8. Các quyết định còn mở

1. Ngày bắt đầu bán và thời hạn cần app.
2. Số người đồng thời, số SKU và số đơn/ngày dự kiến.
3. Có bắt buộc tự đồng bộ Shopee trong bản đầu không.
4. Chính sách đặt trước thực tế áp dụng cho tài khoản Shopee và khả năng đáp ứng hạn giao.
5. Phương pháp giá vốn, phân bổ phí, thời điểm chốt và xử lý thiếu/lỗi.
6. Vai trò người dùng, quyền duyệt điều chỉnh và cách xác thực.
7. Hosting, file, backup, phân phối iPhone và giới hạn ngân sách vận hành.
8. Nghĩa vụ đăng ký, nhập khẩu, thuế, hóa đơn và dữ liệu cá nhân theo tình hình thực tế. Tài liệu này không xác nhận tuân thủ pháp luật.

Kế hoạch triển khai: [project-plan.md](project-plan.md).
