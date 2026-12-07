# Kiểm thử tự động bằng Katalon Studio — Pet Care Platform (Issue #19)

Dự án kiểm thử WebUI đặt tại `katalon/PetCarePlatform` phục vụ yêu cầu kiểm thử tự động PA5 bằng **Katalon Studio** (phiên bản miễn phí), khởi đầu với **2 kịch bản đăng nhập UC02**.

## 1. Yêu cầu trước khi chạy

- **Node.js 22 LTS** (khuyến nghị của dự án cho `better-sqlite3` 11.x) để chạy máy chủ ứng dụng cục bộ.
- **Katalon Studio** (bản miễn phí, đã đăng nhập tài khoản Katalon trong ứng dụng).
- **Trình duyệt Google Chrome** (trình duyệt kiểm chứng chính; tương thích chạy lại trên Microsoft Edge).

## 2. Khởi tạo dữ liệu mẫu mới & chạy ứng dụng

1. Dừng server backend nếu đang chạy trên cổng `3000`.
2. Xóa thư mục dữ liệu cục bộ để sinh lại dữ liệu mẫu sạch từ đầu:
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

## 3. Mở dự án & chạy bộ kiểm thử UC02

1. Mở **Katalon Studio** → **Open Project** → chọn thư mục `katalon/PetCarePlatform`.
2. Mở **Test Suites → `TS_UC02_Login`** và bấm **Run** với trình duyệt **Chrome** (hoặc Edge).
3. Bộ chạy thử thực thi theo thứ tự cố định:
   - **`TC_UC02_01_LoginSuccess`** (Kịch bản 1): Đăng nhập bằng `an.owner@example.com` / `Password123` → kiểm chứng chuyển về trang chủ chủ thú cưng, hiển thị `"Xin chào, Nguyễn Văn An"` và nút `"Đăng xuất"`.
   - **`TC_UC02_02_LoginWrongPassword`** (Kịch bản 2): Đăng nhập với mật khẩu sai → kiểm chứng hiển thị thông báo lỗi chung `"E-mail hoặc mật khẩu không đúng."` và giữ nguyên ở trang `"Đăng nhập"`.

## 4. Lưu ý chống khóa tài khoản khi chạy lặp

- Hệ thống khóa tài khoản **15 phút** sau **5 lần nhập sai mật khẩu liên tiếp**.
- Khi chạy nguyên bộ **`TS_UC02_Login`**, `TC_UC02_01_LoginSuccess` luôn chạy trước để đặt lại bộ đếm đăng nhập sai của `an.owner@example.com` về `0`, nên bạn có thể chạy lặp bộ này nhiều lần liên tiếp mà không bị khóa tài khoản.
- **Nếu chạy lẻ riêng `TC_UC02_02_LoginWrongPassword`** từ **5 lần liên tiếp trở lên**, tài khoản `an.owner@example.com` sẽ bị khóa; hãy chạy lại `TC_UC02_01_LoginSuccess` trước lần thứ 5 hoặc xóa `backend/data` rồi khởi động lại `backend` để đặt lại trạng thái.
