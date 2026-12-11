"""Generate Excel (.xlsx) statistics workbooks for exam rooms."""

from io import BytesIO

from fastapi import HTTPException
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from app.models.models import TrangThaiBaiLam
from app.schemas.statistics import RoomStatisticsResponseSchema


STATUS_LABELS = {
    TrangThaiBaiLam.HOAN_THANH: "Đã hoàn thành",
    TrangThaiBaiLam.MAT_KET_NOI: "Mất kết nối",
    TrangThaiBaiLam.DANG_THI: "Chưa hoàn thành",
}


def generate_room_statistics_xlsx(
    room_code: str,
    class_name: str,
    stats: RoomStatisticsResponseSchema,
) -> BytesIO:
    try:
        wb = Workbook()
        header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
        header_font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
        bold_font = Font(name="Arial", size=11, bold=True)
        body_font = Font(name="Arial", size=11)

        # Sheet 1: Bảng điểm thí sinh
        ws_scores = wb.active
        ws_scores.title = "Bảng điểm"
        ws_scores.append([f"BẢNG ĐIỂM PHÒNG THI - {class_name} (Mã: {room_code})"])
        ws_scores["A1"].font = Font(name="Arial", size=13, bold=True)
        ws_scores.append([
            f"Tổng thí sinh: {stats.tong_thi_sinh}",
            f"Đã nộp: {stats.so_bai_hoan_thanh}",
            f"Điểm TB: {round(stats.diem_trung_binh, 2) if stats.so_bai_hoan_thanh else '—'}",
            f"Cao nhất: {round(stats.diem_cao_nhat, 2) if stats.so_bai_hoan_thanh else '—'}",
        ])
        ws_scores.append([])
        headers = ["Hạng", "Họ và tên", "Trạng thái", "Điểm / 10"]
        ws_scores.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws_scores.cell(row=4, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="center")

        rank = 0
        prev_score = None
        for idx, student in enumerate(stats.students):
            completed = student.trang_thai == TrangThaiBaiLam.HOAN_THANH and student.diem_so is not None
            if completed:
                rank = rank if (prev_score is not None and student.diem_so == prev_score) else idx + 1
                prev_score = student.diem_so
            row_values = [
                rank if completed else "",
                student.ho_va_ten,
                STATUS_LABELS.get(student.trang_thai, "Chưa hoàn thành"),
                round(student.diem_so, 2) if completed else "",
            ]
            ws_scores.append(row_values)
            for col_idx in range(1, 5):
                ws_scores.cell(row=ws_scores.max_row, column=col_idx).font = body_font

        ws_scores.column_dimensions["A"].width = 12
        ws_scores.column_dimensions["B"].width = 32
        ws_scores.column_dimensions["C"].width = 20
        ws_scores.column_dimensions["D"].width = 14

        # Sheet 2: Phân tích từng câu hỏi
        ws_items = wb.create_sheet(title="Phân tích câu hỏi")
        ws_items.append([f"PHÂN TÍCH CÂU HỎI - {class_name} (Mã: {room_code})"])
        ws_items["A1"].font = Font(name="Arial", size=13, bold=True)
        ws_items.append([])
        q_headers = ["Câu", "Nội dung câu hỏi", "Đáp án đúng", "Số lượt trả lời", "Số lượt đúng", "Tỉ lệ đúng (%)", "Chọn A", "Chọn B", "Chọn C", "Chọn D"]
        ws_items.append(q_headers)
        for col_idx in range(1, len(q_headers) + 1):
            cell = ws_items.cell(row=3, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="center")

        for idx, item in enumerate(stats.question_analysis, start=1):
            ws_items.append([
                idx,
                item.noi_dung,
                item.dap_an_dung,
                item.so_luot_tra_loi,
                item.so_luot_dung,
                item.ty_le_dung,
                item.phan_bo_dap_an.get("A", 0),
                item.phan_bo_dap_an.get("B", 0),
                item.phan_bo_dap_an.get("C", 0),
                item.phan_bo_dap_an.get("D", 0),
            ])
            for col_idx in range(1, len(q_headers) + 1):
                ws_items.cell(row=ws_items.max_row, column=col_idx).font = body_font

        ws_items.column_dimensions["A"].width = 8
        ws_items.column_dimensions["B"].width = 48
        ws_items.column_dimensions["C"].width = 14
        ws_items.column_dimensions["D"].width = 16
        ws_items.column_dimensions["E"].width = 14
        ws_items.column_dimensions["F"].width = 15
        for col in ["G", "H", "I", "J"]:
            ws_items.column_dimensions[col].width = 10

        output = BytesIO()
        wb.save(output)
        output.seek(0)
        return output
    except Exception as exc:
        raise HTTPException(503, "Không thể xuất bảng điểm Excel. Vui lòng thử lại.") from exc
