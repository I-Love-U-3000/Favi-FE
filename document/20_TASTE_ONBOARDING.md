# C20 — Onboarding gu ảnh

Sau đăng nhập hoặc đăng ký có access token, FE đọc `GET /api/taste/onboarding-status`.
`completed=false` chuyển tới `/{locale}/onboarding/taste`; `true` vào `/home`.
Nếu kiểm tra status lỗi, vẫn mở onboarding để người dùng có thể thử tải ảnh hoặc bỏ qua.
Đăng ký không trả token giữ luồng chuyển tới đăng nhập hiện có.

Trang dùng `GET /api/taste/onboarding-grid` trả trực tiếp mảng 24 ảnh, không gọi từng bài.
Giữ nguyên `mediaUrl`, bao gồm `/seed-assets/...` qua rewrite gateway hiện có.
Cho chọn 6–10 ảnh, hiển thị bộ đếm; đủ 10 chỉ cho bỏ chọn ảnh đã chọn.
Nút Tiếp tục chỉ bật trong khoảng hợp lệ và gửi `{postIds}` tới
`POST /api/taste/onboarding` qua `fetchWrapper` với Idempotency-Key hiện có.
Chặn gửi đồng thời; thành công chuyển tới feed `/home`. Lỗi giữ lựa chọn để thử lại.

Bỏ qua chuyển tới feed, không ghi hồ sơ hoặc đánh dấu completed ở BE; lần đăng nhập
sau vẫn hỏi lại nếu chưa hoàn thành. Không có endpoint skip trong hợp đồng C12.
Truy cập trang khi chưa đăng nhập chuyển tới login sau khi AuthProvider tải xong.
Toàn bộ chuỗi mới có VI/EN; ảnh chọn dùng button hỗ trợ bàn phím và aria-pressed.

Không thay BE, thuật toán K2, key hoặc stack. Không khởi động dev server.

## Kiểm chứng C20

- `npm run build`: pass, route `/[locale]/onboarding/taste` được build.
- `node tests/taste-onboarding.cjs`: pass; 24 ảnh, ngưỡng 0/5/6/10, không chọn
  quá 10, bỏ chọn, chặn submit thiếu ảnh, submit vào feed, skip không POST, key VI/EN.
- TypeScript Compiler API với options từ `tsconfig.json`: 0 diagnostic cho hai file
  mới `tasteAPI.ts` và `onboarding/taste/page.tsx`.
- `npx tsc --noEmit --pretty false`: bị chặn bởi lỗi cú pháp có sẵn trong
  `tsconfig.server.ts` (file JSON mang đuôi `.ts`), không sửa ngoài scope.
- Không chạy UI/E2E qua trình duyệt; không khởi động dev server.

Lỗi môi trường: sandbox không truy cập được Node/npm qua nvm. Chạy kiểm tra
bằng `C:\nvm4w\nodejs` ngoài sandbox; không cài thêm dependency.
