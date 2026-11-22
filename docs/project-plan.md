# Kế hoạch dự án Em Xinh House

Ngày ghi nhận: 22/11/2026.

Trạng thái: kế hoạch đề xuất, chưa ước lượng lịch hoặc xác nhận mốc phát hành. Không có tính năng nào được tuyên bố đã triển khai.

Kiến trúc và bối cảnh: [architecture.md](architecture.md).

## 1. Mục tiêu nghiệm thu

Hỗ trợ online và offline với số liệu tiền/hàng chính xác theo quy tắc đã duyệt, đối soát được và khôi phục được. Web, desktop và iPhone sử dụng chung backend và dữ liệu. Không lấy mục tiêu học Rust làm tiêu chí cắt giảm chất lượng.

## 2. Các mốc và phụ thuộc

### Mốc 1 — Đặc tả và số liệu chuẩn

- Xác nhận phạm vi, giả định, thuật ngữ, vai trò và các trạng thái.
- Mô tả nhập dự trữ, mua theo đơn đặt trước, nhận hàng, online/offline, đổi trả và tiền sàn.
- Chốt tiền tệ/làm tròn, phân bổ chi phí, giá vốn, thời điểm chốt và điều chỉnh.
- Thu thập đơn mua, thanh toán, phí vận chuyển và báo cáo sàn mẫu đã che dữ liệu nhạy cảm.
- Lập tình huống có số tồn, tiền, công nợ và trạng thái cuối được tính độc lập.
- Xác minh điều kiện đặt trước Shopee; xác định phần việc pháp lý cần người có chuyên môn xử lý.

Điều kiện qua mốc: chủ dự án duyệt quy tắc và kết quả mẫu; các điểm chưa rõ được ghi thành quyết định mở, không ngầm giả định.

### Mốc 2 — Nền tảng, mua và kho

Phụ thuộc mốc 1 cho phần tương ứng.

- Backend, database migration, xác thực, phân quyền cơ bản và lịch sử thao tác.
- Sản phẩm/biến thể, nhà cung cấp, đơn mua, khoản thanh toán, nhận hàng và chứng từ kho.
- Giữ hàng, phân bổ và điều chỉnh kiểm kê có kiểm soát.

Điều kiện qua mốc: nhập đủ/thiếu/sai/lỗi, nhận nhiều lần, hủy và kiểm kê đều có kết quả đúng; không tăng tồn chỉ vì đã trả tiền; không tạo trùng khi thử lại.

### Mốc 3 — Bán online và offline

Phụ thuộc mốc 2.

- Bán tại nhà: tiền mặt/chuyển khoản/kết hợp, giảm giá, tiền thối và xuất kho.
- Đơn Shopee nhập thủ công, hàng sẵn/đặt trước, nhu cầu mua và phân bổ nguồn đáp ứng.
- Theo dõi hạn giao, hủy, nhận hàng trả, đổi hàng và hoàn tiền riêng biệt.
- Không tự động thay đổi đơn mua khi khách hủy đơn bán.

Điều kiện qua mốc: không dùng trùng tồn hoặc lượng phân bổ; xử lý đồng thời đúng; đổi/trả một phần truy được giao dịch gốc. Cả online và offline đều phải có kiểm thử.

### Mốc 4 — Chi phí, tiền và báo cáo

Phụ thuộc dữ liệu và quy tắc của các mốc 1–3.

- Ngoại tệ, khoản thẻ tạm/chính thức, phí ship trả trước và điều chỉnh/hoàn tiền.
- Phân bổ chi phí, giá vốn tạm/chốt và tác động của điều chỉnh tới báo cáo.
- Thu/chi, chốt tiền, phí/khấu trừ, quyết toán sàn và tiền ngân hàng.
- Báo cáo doanh thu, tồn, giá vốn và chênh lệch; truy ngược tới nguồn.

Điều kiện qua mốc: tổng phân bổ khớp chi phí; số liệu đối chiếu khớp chứng từ; không dùng tiền sàn chuyển về làm doanh thu; không ghi trùng phí.

### Mốc 5 — Web, desktop và iPhone

Thử nghiệm khả năng build/phân phối iPhone sớm; hoàn thiện sau các luồng lõi.

- Angular responsive và đóng gói Tauri.
- Kiểm tra bàn phím, điều hướng, thao tác trên iPhone và các chức năng thiết bị thực sự cần.
- Trạng thái đang gửi, thành công, thất bại và chưa xác định; tra cứu kết quả an toàn khi kết nối gián đoạn.

Điều kiện qua mốc: chạy trên thiết bị thật; không tạo trùng giao dịch khi bấm lại, mở lại app hoặc mất mạng.

### Mốc 6 — Chạy thử và sẵn sàng vận hành

Phụ thuộc mốc 2–5 và các nghĩa vụ cần hoàn tất trước hoạt động thực tế.

- Chọn môi trường, cấu hình bí mật, HTTPS, giám sát và backup.
- Chốt quy trình khi lỗi mạng, sai dữ liệu, restore và cập nhật phiên bản.
- Đối chiếu song song với chứng từ, báo cáo sàn, tiền và kiểm kê thực tế.
- Thử khôi phục; xác nhận mức mất dữ liệu/thời gian phục hồi chấp nhận được.

Điều kiện qua mốc: bộ nghiệm thu được duyệt; chênh lệch được giải thích và xử lý; không còn lỗi nghiêm trọng ảnh hưởng tiền/hàng; có người chịu trách nhiệm vận hành. Chỉ khi đó mới quyết định dùng app làm nguồn dữ liệu chính.

### Mốc 7 — Import và tích hợp sàn

Có thể khảo sát sớm; triển khai theo quyết định phạm vi và điều kiện tài khoản.

- Import từ file thật, preview lỗi và chống nhập trùng.
- Xác minh API, quyền tài khoản, xác thực, giới hạn và khả năng đồng bộ đơn/tồn.
- Xử lý dữ liệu trễ, lặp, thiếu, trạng thái không đúng thứ tự và đối soát sau đồng bộ.
- TikTok Shop được triển khai theo ưu tiên được xác nhận sau.

Điều kiện qua mốc: nhập lại không tăng số liệu; lỗi một phần được báo và phục hồi; đối soát được với nguồn sàn. Nếu tự đồng bộ Shopee bắt buộc ở bản đầu, chuyển phần việc này thành phụ thuộc của mốc 6 và lập lại lịch.

## 3. Bộ tình huống bắt buộc

| Nhóm | Tình huống cần có kết quả chuẩn |
| --- | --- |
| Nhập hàng | Đủ, thiếu, sai mẫu, lỗi, nhận nhiều lần |
| Chi phí | Gộp/tách đơn và kiện, nhiều loại hàng, làm tròn và điều chỉnh |
| Thanh toán mua | VISA/Alipay, tạm/chính thức, phí đã bao gồm, hoàn tiền |
| Bán offline | Tiền mặt, chuyển khoản, kết hợp, giảm giá, tiền thối |
| Đặt trước | Nhiều đơn gom mua, nhận thiếu, phân bổ một phần, khách hủy sau khi đã mua |
| Hậu mãi | Đổi size, trả một phần, hoàn tiền không trả hàng, hàng trả bị lỗi |
| Quyết toán | Phí/thuế theo báo cáo, điều chỉnh muộn, số dư sàn và tiền ngân hàng |
| Đồng thời | Hai người dùng lượng tồn cuối, sửa cùng chứng từ |
| Thử lại | Request lặp, mất phản hồi sau commit, import cùng file nhiều lần |
| Vận hành | Lỗi giao dịch giữa chừng, lỗi mạng, restore backup và kiểm tra số liệu |

Test được viết theo Given–When–Then; tên test theo quy ước repository. Ưu tiên kiểm thử nghiệp vụ và integration với PostgreSQL cho transaction/ràng buộc; kiểm thử đầu cuối cho luồng quan trọng. Có một vòng review độc lập và sửa lỗi cho phần triển khai không đơn giản trước nghiệm thu.

## 4. Thông tin còn cần để lập lịch

1. Ngày dự kiến bắt đầu bán và thời điểm cần ứng dụng.
2. Số người đồng thời, số SKU mẫu–màu–size và số đơn/ngày ba tháng đầu.
3. Tự đồng bộ Shopee có bắt buộc trong lần phát hành đầu không.

Chưa hứa lịch trước khi biết ba thông tin này và xác minh các phụ thuộc bên ngoài.

## 5. Rủi ro và cách kiểm soát

- Hạn Shopee không phù hợp thời gian nhập: kiểm tra trên tài khoản thực trước nhận đơn; lưu hạn từng đơn.
- Chưa tích hợp tồn sàn: quy trình phân bổ/cập nhật thủ công, đối soát định kỳ; không tuyên bố tự ngăn mọi đơn vượt tồn trên sàn.
- Thiếu phí hoặc chưa kiểm nhận: hiển thị giá vốn tạm, không báo lãi đã chốt.
- Free tier không đạt yêu cầu: đo và đánh giá; thu hẹp triển khai hoặc xin quyết định ngân sách, không bỏ bảo vệ dữ liệu.
- Chưa xác minh pháp lý: tách khảo sát/hoàn tất thủ tục khỏi tính năng phần mềm; app không thay thế tư vấn hay chứng từ hợp lệ.

## 6. Bước thực hiện tiếp theo

Xác nhận ba thông tin lập lịch, sau đó thực hiện mốc 1 bằng một bộ ví dụ số liệu xuyên suốt từ mua hàng đến bán, đổi trả và quyết toán. Chưa scaffold ứng dụng trước khi quy tắc lõi đủ rõ.
