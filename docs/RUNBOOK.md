# Sổ tay vận hành

Bản mô phỏng học thuật. Các bước dưới đây áp dụng cho môi trường demo (`pnpm dev`) và mô tả cách làm khi có môi trường thật.

Nguyên tắc chung:

- Không sửa tay các bảng do indexer ghi: `deals.state`, `holdings`, `parcels.token_id`, `record_version` (quy tắc 1). CSDL cũng chặn API ghi vào các cột này.
- Mọi sửa chữa đi qua chuỗi khối hoặc qua quy trình nghiệp vụ, rồi để indexer phản ánh lại.

Công cụ xem tình trạng:

| Cần xem                                        | Ở đâu                                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| Indexer đang ở khối nào, cách đầu chuỗi bao xa | Trang `/quan-tri` (gọi `GET /admin/sync`)                                          |
| Kết quả đối soát                               | Trang `/kiem-toan` (gọi `GET /admin/reconciliations`)                              |
| Lệnh gửi ngân hàng mô phỏng                    | Bảng `chain_outbox` (trạng thái `PENDING`, `SENT`, `CONFIRMED`, `FAILED`)          |
| Sự kiện chuỗi không khớp hồ sơ nào             | Bảng `chain_events`, và dòng `UNMATCHED_EVENT` trong `reconciliations`             |
| Nhật ký dịch vụ                                | Mỗi dòng là một đối tượng JSON có `level`, `service`, `message`, `requestId` (API) |

## 1. Indexer dừng

Dấu hiệu:

- Nhật ký có dòng `"level":"error"` với `"message":"Indexer dừng"`.
- Trang `/quan-tri` cho thấy khối đã đồng bộ đứng yên, trong khi đầu chuỗi vẫn tăng.
- Người dùng ký xong nhưng trang theo dõi vẫn ở bước cũ: giao dịch chuỗi đã xong, chỉ CSDL chưa cập nhật.

Indexer dừng hẳn thay vì chạy tiếp với dữ liệu sai. Cách xử lý theo thông điệp lỗi:

| Lỗi                                 | Nguyên nhân                                                                        | Làm gì                                                                                                                                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lỗi kết nối RPC                     | Node chuỗi tắt hoặc `RPC_URL` sai                                                  | Sửa node hoặc `RPC_URL`, chạy lại `pnpm --filter @land/indexer start`. Indexer đọc tiếp từ con trỏ đã lưu, không xử lý lại khối nào.                                                                                                                                 |
| `ReorgDetected`                     | Hash của khối đã xử lý khác hash trên chuỗi: chuỗi bị tổ chức lại hoặc bị dựng lại | Demo: chuỗi Hardhat đã khởi động lại, chạy `pnpm demo:reset` để dựng lại cả chuỗi và CSDL. Môi trường thật: tăng `INDEXER_CONFIRMATIONS` để indexer chỉ đọc khối đã đủ xác nhận, rồi khôi phục CSDL từ bản sao lưu trước khối bị tổ chức lại và cho indexer đọc lại. |
| Lỗi ràng buộc CSDL (SQLSTATE 23xxx) | Sự kiện trên chuỗi trái với ràng buộc nghiệp vụ trong CSDL                         | Không thử lại: thử lại không sửa được. Đọc sự kiện trong nhật ký, đối chiếu với hồ sơ, báo nhóm phát triển. Không nới ràng buộc để indexer chạy qua.                                                                                                                 |

Lệnh gọi thẳng hợp đồng, không qua API, không làm indexer dừng. Indexer ghi một dòng `UNMATCHED_EVENT` rồi chạy tiếp. Người kiểm toán xem dòng đó ở `/kiem-toan`.

## 2. Lệch đối soát

Indexer đối soát mỗi `INDEXER_RECONCILE_INTERVAL_MS` (mặc định 10 phút), tại đúng khối mà CSDL đang phản ánh. Đối soát chỉ ghi kết quả, không tự sửa. Mỗi dòng `matched = false` ở `/kiem-toan` cho biết phạm vi:

| Phạm vi        | So sánh                                                             | Làm gì khi lệch                                                                                                                        |
| -------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `HOLDER`       | Người giữ bản ghi trong `holdings` và chủ token trên `LandRegistry` | Chuỗi là nguồn đúng. Tìm trong `chain_events` sự kiện chưa được xử lý hoặc `UNMATCHED_EVENT` của thửa đó.                              |
| `RECORD_HASH`  | Hash bản ghi tính từ CSDL và hash trên chuỗi                        | Thuộc tính thửa đất trong CSDL đã đổi mà không có hồ sơ biến động được duyệt. Lập hồ sơ `UPDATE_RECORD` qua hai cán bộ, không sửa tay. |
| `RESTRICTION`  | Hạn chế đang mở trong CSDL và cờ hạn chế trên chuỗi                 | Kiểm tra quyết định của cơ quan có thẩm quyền, ghi hoặc gỡ lại qua trang `/can-bo/han-che`.                                            |
| `BANK_BALANCE` | Tổng phong tỏa trừ tổng đã chi trả, so với tổng cung biên nhận VND  | Xem `chain_outbox` có lệnh `FAILED` hoặc kẹt ở `SENT` không. Đối chiếu với sổ của ngân hàng (mock-gateway) theo `idempotency_key`.     |

Trước khi kết luận là lệch thật, xem `/quan-tri`: nếu indexer đang tụt lại thì lần đối soát sau sẽ tự khớp.

## 3. LIS đã ghi sổ nhưng giao dịch chuỗi lỗi

Bối cảnh (DECISIONS D06): khi người ký duyệt bấm "Ký duyệt", API thử giao dịch trước, rồi ghi sổ ở hệ thống thông tin đất đai (LIS), lưu số vào sổ và `registryRef`, sau cùng mới đưa giao dịch cho người ký duyệt ký. Máy chủ không giữ khóa của người ký duyệt (quy tắc 8), nên không tự gửi lại được.

Dấu hiệu: hồ sơ có `registrations.result = 'REGISTERED'` nhưng `settle_tx` còn trống, và giao dịch vẫn ở `REGISTERING`. Hồ sơ đó vẫn nằm trong hàng chờ "Đăng ký sang tên" (`/can-bo/dang-ky`).

Làm gì:

1. Người ký duyệt mở lại hồ sơ và bấm "Ký duyệt: sang tên và chi trả" lần nữa. API không ghi sổ LIS lần hai mà trả lại đúng `registryRef` đã lưu (test `sale.test.ts`, bước ký duyệt).
2. Nếu giao dịch chuỗi bị từ chối vì thửa đất vừa bị kê biên hoặc hạn chế: từ chối hồ sơ và hoàn tiền (`POST /registrations/:id/reject`), rồi báo cơ quan đăng ký hủy bút toán trên LIS theo quy trình của họ.
3. Quá 15 phút mà chưa ký được thì báo người trực. Việc báo này hiện làm tay; hệ thống chưa tự gửi cảnh báo (xem giới hạn trong `README.md`).

## 4. Ngân hàng gửi lặp

Mọi lệnh gửi ngân hàng mô phỏng có `idempotency_key` cố định (`lock:<id>`, `payout:<id>`), lưu trong `chain_outbox`. Mỗi `bank_ref` là duy nhất trong một ngân hàng.

| Trường hợp                                                  | Hệ thống làm gì                                                                                                     | Người vận hành                                                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| API gửi lại lệnh (thử lại sau lỗi mạng)                     | Ngân hàng nhận cùng khóa thì trả lại kết quả cũ, không tạo lệnh thứ hai. Cùng khóa mà khác nội dung thì bị từ chối. | Không cần làm gì.                                                                                     |
| Ngân hàng gọi callback `POST /internal/bank/events` hai lần | Callback cập nhật đúng dòng `chain_outbox` theo khóa; lần hai không đổi gì. Trên chuỗi chỉ có một lệnh.             | Không cần làm gì.                                                                                     |
| Callback sai chữ ký HMAC                                    | API trả 401 và không ghi gì.                                                                                        | Kiểm tra `GATEWAY_HMAC_SECRET` ở hai phía.                                                            |
| Lệnh `FAILED` (không đủ tiền, ngân hàng từ chối)            | Dòng `bank_locks` hoặc `payouts` chuyển `FAILED`, chuỗi không đổi.                                                  | Trang giao dịch ghi “Không thực hiện được” và cho đặt lại lệnh phong tỏa; lý do xem ở phía ngân hàng. |

Các trường hợp này có test trong `apps/mock-gateway/test/gateway.test.ts` ("gửi lặp cùng khóa không tạo lệnh thứ hai", "lỗi gửi lặp: callback đến hai lần nhưng chỉ một lệnh trên chuỗi") và `apps/api/test/records.test.ts` ("accepts only signed partner callbacks").
