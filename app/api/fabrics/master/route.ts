import { NextResponse } from 'next/server';
import { type RowDataPacket } from 'mysql2';
import { db, hasColumn } from '@/lib/db';

interface MasterItemRow extends RowDataPacket {
  id: number;
  name: string;
  code?: string;
}

export async function GET() {
  try {
    const [fabrics] = await db.query<MasterItemRow[]>(`SELECT fabric_id AS id, fabric_name AS name, fabric_code AS code FROM fabrics WHERE is_active = TRUE ORDER BY fabric_name`);
    const [colors] = await db.query<MasterItemRow[]>(
      `SELECT color_id AS id, color_name AS name FROM fabric_colors WHERE is_active = TRUE ORDER BY color_name`
    );
    const [types] = await db.query<MasterItemRow[]>(`SELECT type_id AS id, type_name AS name FROM fabric_types WHERE is_active = TRUE ORDER BY type_name`);
    const [units] = await db.query<MasterItemRow[]>(`SELECT unit_id AS id, unit_name AS name FROM units WHERE is_active = TRUE ORDER BY unit_name`);
    const locationNameColumn = await hasColumn('locations', 'location_name') ? 'location_name' : 'location_code';
    const [locations] = await db.query<MasterItemRow[]>(
      `SELECT location_id AS id, location_code AS code, ${locationNameColumn} AS name FROM locations WHERE is_active = TRUE ORDER BY location_code`
    );

    return NextResponse.json({
      success: true,
      data: {
        fabrics,
        colors,
        types,
        units,
        locations,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Không thể tải danh mục vải.' }, { status: 500 });
  }
}