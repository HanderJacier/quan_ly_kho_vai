import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET() {
  try {
    const [rows] = await db.query(
      `SELECT
        l.location_id,
        l.location_code,
        l.floor_number,
        l.side,
        s.shelf_id,
        s.shelf_code,
        s.shelf_name,
        w.warehouse_code,
        w.warehouse_name,
        CONCAT_WS(' / ', w.warehouse_code, s.shelf_code, l.location_code, l.floor_number, l.side) AS location_name,
        COUNT(r.roll_id) AS roll_count
       FROM locations l
       JOIN shelves s ON l.shelf_id = s.shelf_id
       JOIN warehouses w ON s.warehouse_id = w.warehouse_id
       LEFT JOIN fabric_rolls r ON r.location_id = l.location_id AND r.is_archived = 0
       WHERE l.is_active = TRUE
       GROUP BY l.location_id, l.location_code, l.floor_number, l.side,
                s.shelf_id, s.shelf_code, s.shelf_name,
                w.warehouse_code, w.warehouse_name
       ORDER BY w.warehouse_code, s.shelf_code, l.location_code`
    );

    return NextResponse.json({ success: true, data: rows });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Không thể tải vị trí kho.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}