import { NextResponse } from 'next/server';
import { type ResultSetHeader, type RowDataPacket } from 'mysql2';
import { db } from '@/lib/db';

interface CustomerRow extends RowDataPacket {
  customer_id: number;
  customer_code: string;
  customer_name: string;
  phone: string | null;
  address: string | null;
  is_active: number;
}

// Lấy danh sách khách hàng
export async function GET() {
  try {
    const [rows] = await db.query<CustomerRow[]>(
      `SELECT customer_id, customer_code, customer_name, phone, address, is_active 
       FROM customers 
       WHERE is_active = TRUE 
       ORDER BY customer_name ASC`
    );
    return NextResponse.json({ success: true, data: rows });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Không thể tải khách hàng.' }, { status: 500 });
  }
}

// Tạo mới khách hàng
export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Dữ liệu khách hàng không hợp lệ.' }, { status: 400 });
    }
    const { customer_code, customer_name, phone, address } = body as Record<string, unknown>;

    if (typeof customer_name !== 'string' || !customer_name.trim()) {
      return NextResponse.json(
        { success: false, error: 'Tên khách hàng là bắt buộc' },
        { status: 400 }
      );
    }

    const [result] = await db.query<ResultSetHeader>(
      `INSERT INTO customers (customer_code, customer_name, phone, address) 
       VALUES (?, ?, ?, ?)`,
      [
        typeof customer_code === 'string' && customer_code.trim() ? customer_code.trim() : `KH-${Date.now()}`,
        customer_name.trim(),
        typeof phone === 'string' && phone.trim() ? phone.trim() : null,
        typeof address === 'string' && address.trim() ? address.trim() : null,
      ]
    );

    return NextResponse.json({
      success: true,
      message: 'Thêm khách hàng thành công',
      data: { customer_id: result.insertId, customer_name: customer_name.trim() }
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Không thể thêm khách hàng.' }, { status: 500 });
  }
}