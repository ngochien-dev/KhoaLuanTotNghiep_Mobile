# TechMarket.AI Mobile (React Native + Expo)

Ứng dụng di động Android/iOS của hệ thống **TechMarket.AI** — Sàn thương mại điện tử linh kiện PC tích hợp AI gợi ý sản phẩm theo nhu cầu và ngân sách.

## Tính năng chính
- **Trang chủ & Khám phá**: Tìm kiếm, lọc theo danh mục, tình trạng, sắp xếp giá, yêu thích.
- **Chi tiết sản phẩm**: Xem ảnh, thông số kỹ thuật, hỏi AI đánh giá sản phẩm, thêm vào Build PC, thêm vào giỏ hàng.
- **Trợ lý AI gợi ý theo nhu cầu & ngân sách**: Chat với AI, xem thẻ cấu hình đề xuất, thêm cả bộ vào giỏ hàng hoặc chuyển sang Tự Build PC.
- **Tự Build PC**: Chọn 8 khe linh kiện từ kho hàng thật, kiểm tra 10 luật tương thích realtime, lưu cấu hình đồng bộ tài khoản, thêm cả bộ vào giỏ.
- **Giỏ hàng & Thanh toán**: Gom nhóm theo Cửa hàng / Cá nhân, tính phí vận chuyển, đặt hàng COD / VNPay, quản lý Đơn mua & Sổ địa chỉ.
- **Đổi địa chỉ máy chủ API ngay trong app**: Hỗ trợ đổi IP LAN / Tunnel ngay trên điện thoại mà không cần build lại APK.

## 1. Chạy thử trên điện thoại bằng Expo Go
```bash
cd mobile
npm install
npx expo start
```
Quét mã QR bằng app **Expo Go** trên điện thoại Android (điện thoại và máy tính chạy Spring Boot cùng Wi-Fi). Sau đó bấm biểu tượng **Máy chủ API** ở góc trên màn hình Trang chủ / Đăng nhập để nhập `http://<IP-LAN-may-tinh>:8080/api`.

## 2. Xuất file `.apk` cài trực tiếp lên Android (không cần Android Studio)
Cài EAS CLI và đăng nhập tài khoản Expo miễn phí (tạo tại https://expo.dev):
```bash
npm install -g eas-cli
eas login
cd mobile
eas build -p android --profile preview
```
Sau vài phút EAS sẽ trả về link tải file **`.apk`** trực tiếp về điện thoại Android.
