# C24 — Cache tra cứu tác giả trên feed

Card trên `/[locale]/home` gọi `useProfile(id, { authorLookup: true })`.
Map cấp module giữ promise theo id trong phiên trang: các card đồng thời dùng
chung request; kết quả thành công và 403/404 được giữ lại đến khi tải lại trang.
403/404 trả profile null, giữ avatar/tên fallback hiện có. Lỗi khác không được
cache để lần gọi sau có thể thử lại.

Chỉ lookup tác giả bật cờ bỏ `console.error` cho 403/404 qua profileAPI và
fetchWrapper, kể cả request thử lại sau refresh token. Các lỗi khác vẫn được log.
Lookup hồ sơ thông thường, cập nhật hồ sơ và hành vi revalidation giữ nguyên.
Cache không tự hết hạn: thay đổi quyền xem hồ sơ cần tải lại trang để tra cứu lại.
Không đổi BE, key, dev server hoặc trạng thái stack.

Kiểm tra: `node tests/author-profile-cache.cjs`, `npx tsc --noEmit -p .`,
`npx eslint src/lib/hooks/useProfile.ts src/lib/api/profileAPI.ts src/lib/fetchWrapper.ts 'src/app/[locale]/home/page.tsx'`.

Kết quả: regression test pass (40 lookup đồng thời/id, cache thành công và
403/404, retry/log 500, giữ log lookup thường). `tsc` bị chặn bởi cú pháp có sẵn
trong `tsconfig.server.ts`. Đối chiếu Compiler API với HEAD: 76 diagnostic ở cả
hai bản, không có lỗi mới. ESLint: 40 lỗi và 4 cảnh báo có sẵn trong home và
profileAPI; useProfile và fetchWrapper sạch, không thêm lỗi lint.
`git diff --check` pass. Opus cần kiểm lại Network/Console trên `/vi/home`.
