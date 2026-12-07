# Kiểm thử tự động bằng Katalon Studio — Pet Care Platform (Issues #19 & #20)

Dự án kiểm thử WebUI đặt tại `katalon/PetCarePlatform` phục vụ yêu cầu kiểm thử tự động PA5 bằng **Katalon Studio** (phiên bản miễn phí 11.7.0), bao gồm **4 kịch bản cho UC02 (Đăng nhập) và UC07 (Đặt lịch hẹn)**.

## 1. Yêu cầu trước khi chạy

- **Node.js 22 LTS** (khuyến nghị của dự án cho `better-sqlite3` 11.x) để chạy máy chủ ứng dụng cục bộ.
- **Katalon Studio** (bản miễn phí, đã đăng nhập tài khoản Katalon trong ứng dụng).
- **Trình duyệt Google Chrome** (trình duyệt kiểm chứng chính; tương thích chạy lại trên Microsoft Edge).

## 2. Khởi tạo dữ liệu mẫu mới & chạy ứng dụng

1. Dừng server backend nếu đang chạy trên cổng `3000`.
2. **Chạy từ thư mục gốc của repo** (`petcare-platform`), xóa thư mục dữ liệu cục bộ để sinh lại dữ liệu mẫu sạch từ đầu:
   ```powershell
   Remove-Item -Recurse -Force backend\data -ErrorAction SilentlyContinue
   ```
3. Khởi động ứng dụng:
   ```powershell
   cd backend
   npm start
   ```
4. Kiểm tra ứng dụng mở được tại `http://localhost:3000`.

> Nếu bạn chạy dev server Vite ở cổng khác (ví dụ `http://localhost:5173`), mở **Profiles → `default`** trong Katalon Studio và đổi giá trị biến `BASE_URL`.

## 3. Mở dự án & các bộ kiểm thử (Test Suites)

1. Mở **Katalon Studio** → **Open Project** → chọn thư mục `katalon/PetCarePlatform`.
2. Chọn một trong các Test Suite sau rồi bấm **Run** với trình duyệt **Chrome** (hoặc Edge):
   - **`TS_UC02_Login`** (2 ca UC02):
     - `TC_UC02_01_LoginSuccess`: Đăng nhập `an.owner@example.com` / `Password123` → kiểm chứng trang chủ `"Xin chào, Nguyễn Văn An"`, tên người dùng và nút `"Đăng xuất"`.
     - `TC_UC02_02_LoginWrongPassword`: Đăng nhập với mật khẩu sai → kiểm chứng thông báo `"E-mail hoặc mật khẩu không đúng."` và giữ nguyên trang `"Đăng nhập"`.
   - **`TS_UC07_Booking`** (2 ca UC07):
     - `TC_UC07_01_BookSlotSuccess`: Đăng nhập `an.owner@example.com`, chọn `"Happy Paws Pet Spa"` → dịch vụ `"Tắm vệ sinh"` → thú cưng `"Milo (Chó)"` → ngày làm việc hợp lệ (+3 ngày, tránh Chủ nhật) → chọn khung giờ trống đầu tiên → kiểm tra tóm tắt và xác nhận đặt lịch → kiểm chứng thông báo `"Đặt lịch thành công"` và lịch hẹn mới xuất hiện ở `/bookings` với trạng thái `"Đã xác nhận"`.
     - `TC_UC07_02_SlotTakenConflict`: Đăng nhập `an.owner@example.com`, chọn `"Bubble Pet Grooming"` → dịch vụ `"Tắm sấy"` → ngày làm việc hợp lệ (+4 ngày, tránh Thứ Hai) → chọn khung giờ trống đầu tiên để mở tóm tắt đặt lịch; đồng thời gọi API đăng ký chủ thú cưng thứ 2 đặt trước chính khung giờ đó → bấm `"Xác nhận đặt lịch"` trên trình duyệt → kiểm chứng cảnh báo `"Khung giờ này vừa có người đặt. Vui lòng chọn khung giờ khác."`, khung tóm tắt đóng lại, khung giờ bị trùng biến mất khỏi danh sách và các khung giờ thay thế vẫn hiển thị.
   - **`TS_PA5_All_Automated`** (tổng hợp cả **4 ca**: `TC_UC02_01` → `TC_UC02_02` → `TC_UC07_01` → `TC_UC07_02`): Dùng để chạy toàn bộ bộ kiểm thử tự động Katalon cho báo cáo PA5.

## 4. Lưu ý khi chạy lặp nhiều lần

- **Chống khóa tài khoản (UC02)**: Hệ thống khóa tài khoản **15 phút** sau **5 lần nhập sai mật khẩu liên tiếp**. Trong `TS_UC02_Login` và `TS_PA5_All_Automated`, `TC_UC02_01_LoginSuccess` luôn chạy trước `TC_UC02_02_LoginWrongPassword` để đặt lại bộ đếm sai về `0`. Nếu chạy lẻ `TC_UC02_02` từ 5 lần liên tiếp trở lên, hãy chạy lại `TC_UC02_01` hoặc xóa `backend\data` và khởi động lại backend.
- **Chống trùng khung giờ (UC07)**: Cả `TC_UC07_01` và `TC_UC07_02` đều tự động chọn khung giờ trống đầu tiên còn lại (`btn_FirstFreeSlot`) ở ngày tương lai hợp lệ, nên có thể chạy lặp nhiều lần liên tiếp mà không xung đột slot của lượt trước.
- **Tài liệu báo cáo PA5**: Báo cáo và ảnh chụp kết quả chạy `TS_PA5_All_Automated` được tổng hợp trong `docs/test/AutomatedTesting_Katalon.docx`.
