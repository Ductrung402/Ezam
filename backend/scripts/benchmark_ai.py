"""Benchmark Gemini AI quiz generation latency and schema accuracy on sample texts."""

from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.gemini_service import generate_quiz_from_text

SAMPLES = [
    (
        "Hoa hoc 8 - Nuoc va Oxi",
        "Nước có công thức hóa học là H2O, sôi ở 100 độ C và đóng băng ở 0 độ C tại áp suất khí quyển tiêu chuẩn. "
        "Khí oxi có công thức O2, chiếm khoảng 21% thể tích không khí và duy trì sự cháy, sự hô hấp.",
        3,
    ),
    (
        "Vat ly 9 - Dinh luat Om",
        "Định luật Ôm phát biểu rằng cường độ dòng điện chạy qua dây dẫn tỉ lệ thuận với hiệu điện thế đặt vào hai đầu dây "
        "và tỉ lệ nghịch với điện trở của dây: I = U / R. Đơn vị của cường độ dòng điện là Ampe (A), hiệu điện thế là Vôn (V), điện trở là Ôm (Ohm).",
        3,
    ),
    (
        "Tin hoc 10 - Mang may tinh",
        "Mạng cục bộ (LAN) kết nối các máy tính trong phạm vi hẹp như phòng học hoặc tòa nhà. "
        "Giao thức HTTP dùng để truyền tải siêu văn bản trên Web, còn HTTPS bổ sung lớp mã hóa TLS để bảo mật dữ liệu truyền đi.",
        3,
    ),
]


def main():
    print("=== EZAM AI QUIZ GENERATION BENCHMARK ===")
    passed = 0
    latencies = []
    for idx, (title, text, count) in enumerate(SAMPLES, start=1):
        start = time.perf_counter()
        try:
            questions = generate_quiz_from_text(text, count)
            elapsed = time.perf_counter() - start
            latencies.append(elapsed)
            passed += 1
            print(f"[{idx}/{len(SAMPLES)}] PASS | {title} | {len(questions)}/{count} cau | {elapsed:.2f}s")
        except Exception as exc:
            elapsed = time.perf_counter() - start
            print(f"[{idx}/{len(SAMPLES)}] FAIL | {title} | {elapsed:.2f}s | {exc}")
    avg = sum(latencies) / len(latencies) if latencies else 0.0
    print(f"Summary: {passed}/{len(SAMPLES)} passed ({(passed / len(SAMPLES)) * 100:.1f}%), avg latency: {avg:.2f}s")


if __name__ == "__main__":
    main()
