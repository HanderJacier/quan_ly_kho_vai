import type { PoolConnection } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    getConnection: vi.fn(),
    query: vi.fn(),
  },
  hasColumn: vi.fn(),
}));

import { POST as createCatalogItem } from '@/app/api/catalog/route';
import { POST as createExport } from '@/app/api/export/route';
import { POST as createInbound } from '@/app/api/fabric-rolls/create/route';
import { POST as adjustInventory } from '@/app/api/inventory/adjust/route';
import { POST as transferLocation } from '@/app/api/locations/transfer/route';
import { PATCH as completeCutting, POST as issueForCutting } from '@/app/api/cutting/route';
import { db, hasColumn } from '@/lib/db';

type QueryResponse = [unknown, unknown];

function createConnection(responses: QueryResponse[] = []) {
  const query = vi.fn(async (...args: unknown[]) => {
    void args;
    return responses.shift() ?? [[], []];
  });
  const connection = {
    query,
    beginTransaction: vi.fn(async () => undefined),
    commit: vi.fn(async () => undefined),
    rollback: vi.fn(async () => undefined),
    release: vi.fn(),
  };
  vi.mocked(db.getConnection).mockResolvedValue(connection as unknown as PoolConnection);
  return connection;
}

function postRequest(path: string, body: unknown) {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function patchRequest(path: string, body: unknown) {
  return new Request(`http://localhost${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('inventory workflow APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates an inbound roll and records its opening transaction atomically', async () => {
    const connection = createConnection([
      [[], []],
      [{ insertId: 101 }, []],
      [{ affectedRows: 1 }, []],
    ]);
    vi.mocked(hasColumn).mockResolvedValue(true);

    const response = await createInbound(postRequest('/api/fabric-rolls/create', {
      rolls: [{
        roll_code: 'TEST-IN-1',
        fabric_id: 4,
        quantity_initial: 12.5,
        location_id: 8,
      }],
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      data: { count: 1, insertedIds: [101] },
    });
    expect(connection.beginTransaction).toHaveBeenCalledOnce();
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.rollback).not.toHaveBeenCalled();
    expect(connection.query.mock.calls[2][0]).toContain("'INBOUND'");
  });

  it('rejects an outbound quantity larger than current stock and rolls back', async () => {
    const connection = createConnection([
      [[{ customer_id: 9 }], []],
      [{ insertId: 501 }, []],
      [[{
        roll_id: 3,
        roll_code: 'TEST-OUT-1',
        location_id: 8,
        quantity_remaining: '5',
      }], []],
    ]);

    const response = await createExport(postRequest('/api/export', {
      customer_id: 9,
      items: [{ roll_id: 3, export_quantity: 6 }],
    }));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      error: expect.stringContaining('vượt quá tồn kho hiện tại'),
    });
    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE fabric_rolls'))).toBe(false);
  });

  it('exports stock, records the order details, and marks an empty roll out of stock', async () => {
    const connection = createConnection([
      [[{ customer_id: 9 }], []],
      [{ insertId: 502 }, []],
      [[{
        roll_id: 3,
        roll_code: 'TEST-OUT-2',
        location_id: 8,
        quantity_remaining: '5',
      }], []],
      [{ affectedRows: 1 }, []],
      [{ insertId: 1002 }, []],
      [{ insertId: 1003 }, []],
    ]);

    const response = await createExport(postRequest('/api/export', {
      customer_id: 9,
      items: [{ roll_id: 3, export_quantity: 5 }],
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      data: { order_id: 502 },
    });
    expect(connection.query.mock.calls[3][1]).toEqual([0, 'OUT_OF_STOCK', 3]);
    expect(connection.query.mock.calls[4][0]).toContain("'OUTBOUND'");
    expect(connection.query.mock.calls[5][0]).toContain('INSERT INTO export_details');
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.rollback).not.toHaveBeenCalled();
  });

  it('issues fabric for cutting and reduces the parent roll balance', async () => {
    const connection = createConnection([
      [[{
        roll_id: 12,
        roll_code: 'TEST-CUT-1',
        quantity_remaining: '20',
        status: 'ACTIVE',
        location_id: 8,
      }], []],
      [{ affectedRows: 1 }, []],
      [{ insertId: 701 }, []],
      [{ affectedRows: 1 }, []],
    ]);

    const response = await issueForCutting(postRequest('/api/cutting', {
      parent_roll_id: 12,
      issued_quantity: 7,
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      data: { cutting_id: 701, parent_remaining_qty: 13 },
    });
    expect(connection.query.mock.calls[1][1]).toEqual([13, 'ACTIVE', 12]);
    expect(connection.commit).toHaveBeenCalledOnce();
  });

  it('records a returned remnant and completes the cutting record', async () => {
    const connection = createConnection([
      [[{
        cutting_id: 701,
        roll_id: 12,
        cut_quantity: '7',
        return_completed_at: null,
        parent_roll_code: 'TEST-CUT-1',
        fabric_id: 4,
        color_id: null,
        type_id: null,
        location_id: 8,
        unit_id: 1,
        inbound_date: null,
        expiry_date: null,
        status: 'ACTIVE',
        lot_code: null,
        supplier_name: null,
      }], []],
      [[], []],
      [{ insertId: 702 }, []],
      [{ affectedRows: 1 }, []],
      [{ affectedRows: 1 }, []],
    ]);

    const response = await completeCutting(patchRequest('/api/cutting', {
      cutting_id: 701,
      returned_quantity: 2.5,
      roll_code: 'TEST-REMNANT-1',
      is_saving: false,
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      data: {
        cutting_id: 701,
        returned_roll_id: 702,
        returned_quantity: 2.5,
        used_quantity: 4.5,
      },
    });
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.query.mock.calls[3][0]).toContain("'RETURN_IN'");
    expect(connection.query.mock.calls[4][1]).toEqual([702, null, 4.5, 2.5, 0, 701]);
  });

  it('adjusts stock and writes an adjustment transaction in one transaction', async () => {
    const connection = createConnection([
      [[{
        roll_id: 15,
        roll_code: 'TEST-ADJUST-1',
        quantity_remaining: '9',
        location_id: 8,
        status: 'ACTIVE',
        is_archived: 0,
      }], []],
      [{ affectedRows: 1 }, []],
      [{ insertId: 801 }, []],
    ]);

    const response = await adjustInventory(postRequest('/api/inventory/adjust', {
      roll_id: 15,
      quantity_remaining: 6.5,
      note: 'Kiểm kê thử',
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true });
    expect(connection.query.mock.calls[1][1]).toEqual([6.5, 'ACTIVE', 15]);
    expect(connection.query.mock.calls[2][0]).toContain("'ADJUSTMENT'");
    expect(connection.commit).toHaveBeenCalledOnce();
  });

  it('moves a roll to another location and records the transfer', async () => {
    const connection = createConnection([
      [[{
        roll_id: 21,
        roll_code: 'TEST-TRANSFER-1',
        location_id: 8,
        quantity_remaining: '4.25',
      }], []],
      [[{ location_id: 11 }], []],
      [{ affectedRows: 1 }, []],
      [{ insertId: 901 }, []],
    ]);

    const response = await transferLocation(postRequest('/api/locations/transfer', {
      roll_id: 21,
      to_location_id: 11,
      note: 'Kiểm thử điều chuyển',
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      data: { roll_id: 21, from_location_id: 8, to_location_id: 11 },
    });
    expect(connection.query.mock.calls[2][1]).toEqual([11, 21]);
    expect(connection.query.mock.calls[3][0]).toContain("'TRANSFER'");
    expect(connection.commit).toHaveBeenCalledOnce();
  });

  it('creates a new catalog option from the management form payload', async () => {
    vi.mocked(db.query).mockResolvedValue([{ insertId: 31 }, []] as never);

    const response = await createCatalogItem(postRequest('/api/catalog', {
      kind: 'colors',
      code: 'TEST-COLOR',
      name: 'Màu kiểm thử',
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      data: { id: 31 },
    });
    expect(db.query).toHaveBeenCalledWith(
      'INSERT INTO fabric_colors (color_code, color_name) VALUES (?, ?)',
      ['TEST-COLOR', 'Màu kiểm thử'],
    );
  });
});
