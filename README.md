# Favi-FE

## Chạy với backend local

Yêu cầu Node.js 22 và stack BE local đã chạy. Gateway dùng `http://localhost:5000`.

Chạy từ repo FE:

```powershell
cd favi-fe
npm install
Copy-Item .env.local.example .env.local
npm run build
npm run dev -- --hostname localhost --port 3000
```

Mở `http://localhost:3000`. Dev server do người kiểm tự chạy; C02 không tự khởi động process nền. Không commit `.env.local`.

`.env.local.example` cấu hình `NEXT_PUBLIC_API_URL=http://localhost:5000/api` và `NEXT_PUBLIC_HUB_URL=http://localhost:5000`. Lớp API nối đường dẫn như `/auth/login` vào base URL, không thêm `/api` lần nữa. Thay biến môi trường cần build lại hoặc khởi động lại Next.js.

## Idempotency và refresh

`src/lib/fetchWrapper.ts` tạo UUID mới cho mỗi thao tác POST, PUT, PATCH, DELETE trước lần gửi đầu tiên. Retry sau refresh giữ nguyên key và body; caller có thể truyền `HeadersInit` ở tham số cuối để giữ key khi gọi lại cùng thao tác. Lần gọi mới không truyền key được xem là thao tác mới. Không thêm tự retry lỗi mạng.

Các API upload trong `src/lib/api/postAPI.ts` và `profileAPI.ts` giữ key khi retry. FormData không tự đặt Content-Type để trình duyệt tạo boundary. BE hiện bỏ qua idempotency cho form/multipart, nên key chưa bảo đảm chống tạo bài hoặc upload trùng.

Refresh dùng `POST /api/auth/refresh` với body là chuỗi JSON chứa refresh token. Refresh có key riêng và được BE miễn kiểm tra key. Không log token.

Đặc tả BE: `document/03_IDEMPOTENCY_AND_RELIABILITY.md` trong repo backend.

## Kiểm tra

`npm run build` tạo production build. Cấu hình Next.js hiện bỏ qua type validation và lint trong build; `npx tsc --noEmit` có lỗi sẵn trong `tsconfig.server.ts`, ngoài phạm vi C02.

Luồng gateway C02: đăng ký → đăng nhập → refresh không key → tạo bài bằng form có caption → Like → lặp Like cùng key (replay, không bỏ Like). Kiểm âm: Like thiếu key trả `400 MISSING_IDEMPOTENCY_KEY`; refresh với token rác hoặc access token trả `401`.

### Tài khoản test local C02

Tạo tài khoản test local bằng trang đăng ký (dữ liệu có thể bị xoá khi reseed).

- Post kiểm chứng: `4193b090-7631-41c6-8c2a-1aee5c523994`
- Kết quả: register 200, login 200, refresh không key 200, tạo bài 201, Like 200, replay 200 và tổng reaction vẫn bằng 1.
