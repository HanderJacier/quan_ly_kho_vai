'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, CheckCircle2, AlertCircle, RefreshCw, MapPin, ChevronLeft, ChevronRight, Pencil, Save, X, Boxes, Search } from 'lucide-react';
import { createCatalogOption } from '@/lib/catalog-client';
import SearchableCombobox from '../../components/SearchableCombobox';

interface ShelfOption {
  shelf_id: number;
  shelf_code: string;
  shelf_name: string | null;
  warehouse_code: string;
  warehouse_name?: string;
}

interface FabricRoll {
  roll_id: number;
  roll_code: string;
  fabric_name?: string;
  quantity_remaining: string | number;
  unit_name?: string;
  location_id?: number;
  location_name?: string;
}

interface LocationItem {
  location_id: number;
  location_code: string;
  location_name?: string;
  floor_number?: string | null;
  side?: string | null;
  shelf_id?: number;
  shelf_code?: string;
  shelf_name?: string | null;
  warehouse_code?: string;
  warehouse_name?: string;
  roll_count?: number;
}

interface ShelfMapGroup extends ShelfOption {
  locations: LocationItem[];
  matchesSearch: boolean;
}

interface TransactionLog {
  trans_id: number;
  roll_code: string;
  fabric_name: string;
  quantity: string;
  from_location: string;
  to_location: string;
  transaction_date: string;
  note: string;
}

interface TransferEdit {
  trans_id: number;
  to_location_id: string;
  note: string;
}

export default function LocationTransferPage() {
  const [rolls, setRolls] = useState<FabricRoll[]>([]);
  const [selectedRollCache, setSelectedRollCache] = useState<FabricRoll | null>(null);
  const [rollSearch, setRollSearch] = useState('');
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [inventoryPage, setInventoryPage] = useState(1);
  const inventorySearchRequestRef = useRef(0);
  const shelfRollRequestRef = useRef(0);
  const shelfClickTimerRef = useRef<number | null>(null);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [shelves, setShelves] = useState<ShelfOption[]>([]);
  const [history, setHistory] = useState<TransactionLog[]>([]);
  const [selectedShelf, setSelectedShelf] = useState<ShelfOption | null>(null);
  const [selectedShelfLocation, setSelectedShelfLocation] = useState<LocationItem | null>(null);
  const [shelfRolls, setShelfRolls] = useState<FabricRoll[]>([]);
  const [shelfRollTotal, setShelfRollTotal] = useState(0);
  const [shelfRollPage, setShelfRollPage] = useState(1);
  const [shelfRollsLoading, setShelfRollsLoading] = useState(false);
  const [shelfRollsError, setShelfRollsError] = useState('');
  const [mapWarehouse, setMapWarehouse] = useState('');
  const [mapSearch, setMapSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [activeTransferTab, setActiveTransferTab] = useState<'map' | 'history' | 'shelf'>('map');

  const [selectedRollId, setSelectedRollId] = useState<string>('');
  const [newLocationId, setNewLocationId] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [noteEditorPosition, setNoteEditorPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const noteEditorRef = useRef<HTMLDivElement>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [loading, setLoading] = useState(false);
  const [savingTransferId, setSavingTransferId] = useState<number | null>(null);
  const [editingTransfer, setEditingTransfer] = useState<TransferEdit | null>(null);
  const [fetching, setFetching] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = useCallback(async (page: number, search: string) => {
    setFetching(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '50' });
      if (search.trim()) params.set('search', search.trim());
      const [invRes, locRes, transRes, catalogRes] = await Promise.all([
        fetch(`/api/inventory?${params}`),
        fetch('/api/locations'),
        fetch('/api/transactions?type=TRANSFER'),
        fetch('/api/catalog?kind=locations'),
      ]);

      const invJson = await invRes.json();
      const locJson = await locRes.json();
      const transJson = await transRes.json();
      const catalogJson = await catalogRes.json();

      if (!invRes.ok || !invJson.success) throw new Error(invJson.error || 'Không thể tải tồn kho.');
      if (!locRes.ok || !locJson.success) throw new Error(locJson.error || 'Không thể tải vị trí kho.');
      if (!transRes.ok || !transJson.success) throw new Error(transJson.error || 'Không thể tải lịch sử điều chuyển.');
      if (!catalogRes.ok || !catalogJson.success) throw new Error(catalogJson.error || 'Không thể tải danh sách kệ.');
      setRolls(invJson.data || []);
      setInventoryTotal(invJson.pagination?.total ?? 0);
      setLocations(locJson.data || []);
      setShelves(catalogJson.shelves || []);
      setHistory(transJson.data || []);
    } catch (err) {
      console.error('Lỗi tải dữ liệu:', err);
    } finally {
      setFetching(false);
    }
  }, []);

  const changeInventoryPage = (page: number) => {
    setInventoryPage(page);
    void fetchData(page, rollSearch);
  };

  const searchInventoryRolls = useCallback(async (query: string) => {
    const requestId = ++inventorySearchRequestRef.current;
    setRollSearch(query);
    setInventoryPage(1);
    setFetching(true);

    try {
      const params = new URLSearchParams({ page: '1', pageSize: '50' });
      if (query.trim()) params.set('search', query.trim());
      const response = await fetch(`/api/inventory?${params}`, { cache: 'no-store' });
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || 'Không thể tìm cuộn vải.');
      }
      if (requestId === inventorySearchRequestRef.current) {
        setRolls(json.data || []);
        setInventoryTotal(json.pagination?.total ?? 0);
      }
    } catch (error) {
      if (requestId === inventorySearchRequestRef.current) {
        console.error('Lỗi tìm cuộn vải:', error);
        setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Không thể tìm cuộn vải.' });
      }
    } finally {
      if (requestId === inventorySearchRequestRef.current) setFetching(false);
    }
  }, []);

  const loadShelfRolls = async (
    shelf: ShelfOption,
    page = 1,
    activateTab = true,
    location: LocationItem | null = null
  ) => {
    const requestId = ++shelfRollRequestRef.current;
    setSelectedShelf(shelf);
    setSelectedShelfLocation(location);
    if (activateTab) setActiveTransferTab('shelf');
    setShelfRollPage(page);
    setShelfRollsLoading(true);
    setShelfRollsError('');

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '50',
      });
      if (location) params.set('locationId', String(location.location_id));
      else params.set('shelfId', String(shelf.shelf_id));
      const response = await fetch(`/api/inventory?${params}`, { cache: 'no-store' });
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || 'Không thể tải cuộn trong kệ.');
      }
      if (requestId === shelfRollRequestRef.current) {
        setShelfRolls(json.data || []);
        setShelfRollTotal(json.pagination?.total ?? 0);
      }
    } catch (error) {
      if (requestId === shelfRollRequestRef.current) {
        console.error('Lỗi tải cuộn trong kệ:', error);
        setShelfRollsError(error instanceof Error ? error.message : 'Không thể tải cuộn trong kệ.');
      }
    } finally {
      if (requestId === shelfRollRequestRef.current) setShelfRollsLoading(false);
    }
  };

  const previewShelfRolls = (shelf: ShelfOption, location: LocationItem | null = null) => {
    if (shelfClickTimerRef.current !== null) window.clearTimeout(shelfClickTimerRef.current);
    setSelectedShelf(shelf);
    setSelectedShelfLocation(location);
    setShelfRolls([]);
    setShelfRollTotal(0);
    setShelfRollsLoading(true);
    setShelfRollsError('');
    shelfClickTimerRef.current = window.setTimeout(() => {
      shelfClickTimerRef.current = null;
      void loadShelfRolls(shelf, 1, false, location);
    }, 250);
  };

  const openShelfRolls = (shelf: ShelfOption, location: LocationItem | null = null) => {
    if (shelfClickTimerRef.current !== null) {
      window.clearTimeout(shelfClickTimerRef.current);
      shelfClickTimerRef.current = null;
    }
    void loadShelfRolls(shelf, 1, true, location);
  };

  useEffect(() => {
    void Promise.resolve().then(() => fetchData(1, ''));
  }, [fetchData]);

  useEffect(() => () => {
    if (shelfClickTimerRef.current !== null) window.clearTimeout(shelfClickTimerRef.current);
  }, []);

  useEffect(() => {
    if (!noteEditorOpen) return;

    const updatePosition = () => {
      const anchor = document.getElementById('transfer-note-input');
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 16);
      const height = 200;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const top = rect.bottom + height + 8 <= window.innerHeight
        ? rect.bottom + 4
        : Math.max(8, rect.top - height - 4);
      setNoteEditorPosition({ top, left, width });
    };

    updatePosition();
    window.requestAnimationFrame(() => noteTextareaRef.current?.focus());
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      const anchor = document.getElementById('transfer-note-input');
      if (target instanceof Node && !noteEditorRef.current?.contains(target) && !anchor?.contains(target)) {
        setNoteEditorOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNoteEditorOpen(false);
    };

    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [noteEditorOpen]);

  const selectedRoll = rolls.find((r) => String(r.roll_id) === selectedRollId) || selectedRollCache;
  const shelfRollPageCount = Math.max(1, Math.ceil(shelfRollTotal / 50));

  const addLocation = async (name: string, fields: Record<string, string>) => {
    const option = await createCatalogOption('locations', name, fields);
    setLocations((current) => [...current, {
      location_id: Number(option.value),
      location_code: name,
      location_name: name,
    }].sort((left, right) => left.location_code.localeCompare(right.location_code, 'vi')));
    return option;
  };
  const locationCreateFields = [{
    name: 'shelf_id',
    label: 'Kệ',
    required: true,
    options: shelves.map((shelf) => ({
      value: String(shelf.shelf_id),
      label: `${shelf.warehouse_code} / ${shelf.shelf_code}${shelf.shelf_name ? ` - ${shelf.shelf_name}` : ''}`,
    })),
  }];

  const mapQuery = mapSearch.trim().toLocaleLowerCase('vi');
  const mapShelfGroups: ShelfMapGroup[] = shelves
    .filter((shelf) => !mapWarehouse || shelf.warehouse_code === mapWarehouse)
    .map((shelf) => {
      const shelfLocations = locations.filter((location) =>
        location.shelf_id === shelf.shelf_id
        || (!location.shelf_id && location.shelf_code === shelf.shelf_code && location.warehouse_code === shelf.warehouse_code)
      );
      const shelfMatches = `${shelf.warehouse_code} ${shelf.shelf_code} ${shelf.shelf_name || ''}`
        .toLocaleLowerCase('vi')
        .includes(mapQuery);
      return {
        ...shelf,
        locations: !mapQuery || shelfMatches
          ? shelfLocations
          : shelfLocations.filter((location) =>
            location.location_code.toLocaleLowerCase('vi').includes(mapQuery)
            || `${location.floor_number || ''} ${location.side || ''}`.toLocaleLowerCase('vi').includes(mapQuery)
          ),
        matchesSearch: shelfMatches || shelfLocations.some((location) =>
          location.location_code.toLocaleLowerCase('vi').includes(mapQuery)
          || `${location.floor_number || ''} ${location.side || ''}`.toLocaleLowerCase('vi').includes(mapQuery)
        ),
      };
    })
    .filter((shelf) => !mapQuery || shelf.matchesSearch);
  const mapPositionCount = mapShelfGroups.reduce((count, shelf) => count + shelf.locations.length, 0);
  const mapOccupiedCount = mapShelfGroups.reduce(
    (count, shelf) => count + shelf.locations.filter((location) => Number(location.roll_count || 0) > 0).length,
    0
  );
  const warehouseOptions = Array.from(new Set(shelves.map((shelf) => shelf.warehouse_code))).sort((a, b) => a.localeCompare(b, 'vi'));
  const filteredHistory = history.filter((item) =>
    `${item.trans_id} ${item.roll_code} ${item.fabric_name} ${item.from_location} ${item.to_location} ${item.note}`
      .toLocaleLowerCase('vi')
      .includes(historySearch.trim().toLocaleLowerCase('vi'))
  );

  const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
    if (!selectedRollId) {
      setMessage({ type: 'error', text: 'Vui lòng tìm và chọn cuộn vải cần đổi kệ.' });
      return;
    }
    if (!newLocationId) {
      setMessage({ type: 'error', text: 'Vui lòng chọn kệ lưu trữ mới.' });
      return;
    }

  setLoading(true);
  setMessage(null);

  try {
    const res = await fetch('/api/locations/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roll_id: Number(selectedRollId),
        to_location_id: Number(newLocationId),
        note,
      }),
    });

    const json = await res.json();

    if (json.success) {
      setMessage({ type: 'success', text: json.message });
      setSelectedRollId('');
      setNewLocationId('');
      setNote('');
      void fetchData(inventoryPage, rollSearch); // Tải lại danh sách tồn kho & nhật ký giao dịch
    } else {
      setMessage({ type: 'error', text: json.error || 'Có lỗi xảy ra' });
    }
  } catch {
    setMessage({ type: 'error', text: 'Không thể kết nối máy chủ' });
  } finally {
    setLoading(false);
  }
};

  const startEditingTransfer = (item: TransactionLog) => {
    const location = locations.find((entry) => entry.location_code === item.to_location);
    setEditingTransfer({
      trans_id: item.trans_id,
      to_location_id: location ? String(location.location_id) : '',
      note: item.note || '',
    });
  };

  const handleSaveTransfer = async () => {
    if (!editingTransfer) return;
    setSavingTransferId(editingTransfer.trans_id);
    setMessage(null);

    try {
      const res = await fetch('/api/locations/transfer', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trans_id: editingTransfer.trans_id,
          to_location_id: Number(editingTransfer.to_location_id),
          note: editingTransfer.note,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setMessage({ type: 'error', text: json.error || 'Không thể cập nhật giao dịch.' });
        return;
      }

      setMessage({ type: 'success', text: json.message || 'Đã cập nhật giao dịch điều chuyển.' });
      setEditingTransfer(null);
      await fetchData(inventoryPage, rollSearch);
    } catch {
      setMessage({ type: 'error', text: 'Không thể kết nối máy chủ' });
    } finally {
      setSavingTransferId(null);
    }
  };

  return (
    <div className="mx-auto max-w-screen-2xl space-y-4">
      <div className="flex flex-col gap-3 border border-slate-400 bg-gradient-to-b from-slate-100 to-slate-300 px-3 py-2 shadow-sm xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h1 className="text-sm font-bold text-slate-900">Đổi vị trí kệ</h1>
          <p className="mt-0.5 text-[11px] text-slate-600">Chọn cuộn và vị trí đến để điều chuyển trong kho</p>
        </div>
      </div>

      {message && (
        <div
          className={`flex items-center gap-2 border px-3 py-2 text-xs font-medium ${
            message.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-rose-300 bg-rose-50 text-rose-800'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="flex flex-col gap-2">
      <form noValidate onSubmit={handleSubmit} className="order-2 min-w-0 overflow-hidden border border-slate-400 bg-[#f5f5f5] shadow-md">
        <div className="flex items-center justify-between border-b border-slate-400 bg-gradient-to-b from-white to-slate-200 px-2 py-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-800">
            <ArrowLeftRight className="h-3.5 w-3.5 text-blue-700" />
            <span>Thao tác đổi vị trí</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchData(inventoryPage, rollSearch)}
            disabled={fetching}
            className="flex h-7 items-center gap-1 border border-slate-400 bg-gradient-to-b from-white to-slate-200 px-2 text-[11px] font-semibold text-slate-800 hover:to-slate-300 disabled:opacity-50"
            title="Làm mới dữ liệu"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${fetching ? 'animate-spin' : ''}`} /> Làm mới
          </button>
        </div>

        <div className="grid items-end gap-2 p-2 sm:grid-cols-2 xl:grid-cols-[minmax(220px,2fr)_minmax(200px,1.5fr)_minmax(160px,1.2fr)]">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-700">
              Chọn cuộn vải <span className="text-rose-500">*</span>
            </label>
            <SearchableCombobox
              required
              ariaLabel="Cuộn cần chuyển vị trí"
              value={selectedRollId}
              onChange={(rollId) => {
                setMessage(null);
                const selected = rolls.find((roll) => String(roll.roll_id) === rollId)
                  || (String(selectedRollCache?.roll_id) === rollId ? selectedRollCache : null);
                setSelectedRollCache(selected || null);
                setSelectedRollId(rollId);
                setSelectedRollCache(selected || null);
                if (selected && String(selected.location_id || '') === newLocationId) setNewLocationId('');
              }}
              onQueryChange={searchInventoryRolls}
              placeholder="Tìm mã cuộn, tên vải hoặc vị trí..."
              options={[...rolls, ...(selectedRollCache && !rolls.some((roll) => roll.roll_id === selectedRollCache.roll_id) ? [selectedRollCache] : [])].map((roll) => ({
                value: String(roll.roll_id),
                label: `${roll.roll_code} | ${roll.fabric_name || 'Vải'} - Vị trí hiện tại: ${roll.location_name || 'Chưa xếp kệ'}`,
              }))}
              className="h-8 rounded-none px-3 py-1 pl-8 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-700">
              Chọn kệ lưu trữ mới <span className="text-rose-500">*</span>
            </label>
            <SearchableCombobox
              required
              ariaLabel="Vị trí kệ đích"
              value={newLocationId}
              onChange={(locationId) => {
                setMessage(null);
                setNewLocationId(locationId);
              }}
              placeholder="Tìm vị trí kệ..."
              createFields={locationCreateFields}
              onCreateOption={addLocation}
              options={locations.map((location) => ({
                value: String(location.location_id),
                label: `${location.location_code} (${location.location_name || 'Kệ kho'})`,
              }))}
              className="h-8 rounded-none px-3 py-1 pl-8 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-700">
              Ghi chú điều chuyển
            </label>
            <button
              id="transfer-note-input"
              type="button"
              aria-label="Ghi chú điều chuyển"
              aria-haspopup="dialog"
              aria-expanded={noteEditorOpen}
              aria-controls="transfer-note-editor"
              onFocus={() => setNoteEditorOpen(true)}
              onClick={() => {
                setNoteEditorOpen(true);
                window.requestAnimationFrame(() => noteTextareaRef.current?.focus());
              }}
              title={note || 'Ghi chú'}
              className="flex h-8 w-full min-w-0 items-center border border-slate-400 bg-white px-2 text-left text-[11px] font-medium text-slate-900 focus:border-blue-600 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
            >
              <span className={`truncate ${note ? '' : 'text-slate-500'}`}>{note || 'Ghi chú'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-400 bg-gradient-to-b from-white to-slate-200 px-2 py-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
            <span>Trang {inventoryPage}/{Math.max(1, Math.ceil(inventoryTotal / 50))}</span>
            <button type="button" onClick={() => changeInventoryPage(Math.max(1, inventoryPage - 1))} disabled={fetching || inventoryPage <= 1} aria-label="Trang cuộn trước" className="flex h-7 w-7 items-center justify-center border border-slate-400 bg-gradient-to-b from-white to-slate-200 disabled:opacity-50">
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => changeInventoryPage(inventoryPage + 1)} disabled={fetching || inventoryPage >= Math.ceil(inventoryTotal / 50)} aria-label="Trang cuộn sau" className="flex h-7 w-7 items-center justify-center border border-slate-400 bg-gradient-to-b from-white to-slate-200 disabled:opacity-50">
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <span className="mx-1 h-5 border-l border-slate-400" />
            <span>
              {!selectedRollId ? 'Chọn cuộn trước khi ghi nhận.' : !newLocationId ? 'Chọn vị trí đích trên sơ đồ.' : 'Kiểm tra rồi xác nhận điều chuyển.'}
            </span>
          </div>
          <button
            type="submit"
            disabled={loading || !selectedRollId || !newLocationId}
            className="flex h-8 shrink-0 items-center gap-1.5 border border-blue-800 bg-gradient-to-b from-blue-500 to-blue-700 px-3 text-xs font-bold text-white shadow-sm hover:from-blue-600 hover:to-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>{loading ? 'Đang chuyển...' : 'Xác nhận đổi vị trí'}</span>
          </button>
        </div>
      </form>

      <section className="order-1 space-y-2 border border-slate-400 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-400 bg-gradient-to-b from-white to-slate-200 px-2 py-1.5 xl:flex-row xl:items-center xl:justify-between">
          <div role="tablist" aria-label="Nội dung đổi vị trí" className="flex flex-nowrap items-end gap-1">
            <button
              type="button"
              role="tab"
              aria-selected={activeTransferTab === 'map'}
              onClick={() => setActiveTransferTab('map')}
              className={`h-8 border px-3 text-[11px] font-semibold ${activeTransferTab === 'map' ? 'border-slate-400 border-b-white bg-white text-slate-900' : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-white'}`}
            >
              Sơ đồ kệ ({shelves.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTransferTab === 'history'}
              onClick={() => setActiveTransferTab('history')}
              className={`h-8 border px-3 text-[11px] font-semibold ${activeTransferTab === 'history' ? 'border-slate-400 border-b-white bg-white text-slate-900' : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-white'}`}
            >
              Lịch sử chuyển ({history.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTransferTab === 'shelf'}
              onClick={() => setActiveTransferTab('shelf')}
              className={`h-8 border px-3 text-[11px] font-semibold ${activeTransferTab === 'shelf' ? 'border-slate-400 border-b-white bg-white text-slate-900' : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-white'}`}
            >
              Xem kệ
            </button>
          </div>
          <div className="flex w-full items-center gap-1.5 xl:w-auto">
            {activeTransferTab !== 'shelf' && (
              <label className="relative min-w-0 flex-1 xl:w-64">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={activeTransferTab === 'map' ? mapSearch : historySearch}
                  onChange={(event) => activeTransferTab === 'map'
                    ? setMapSearch(event.target.value)
                    : setHistorySearch(event.target.value)}
                  placeholder={activeTransferTab === 'map' ? 'Tìm kệ hoặc vị trí...' : 'Tìm mã cuộn, vị trí, ghi chú...'}
                  aria-label={activeTransferTab === 'map' ? 'Tìm trong sơ đồ kệ' : 'Tìm trong lịch sử chuyển'}
                  className="h-8 w-full border border-slate-400 bg-white pl-7 pr-2 text-[11px] outline-hidden focus:border-blue-600 focus:ring-1 focus:ring-blue-500"
                />
              </label>
            )}
            {activeTransferTab === 'map' && (
              <select
                value={mapWarehouse}
                onChange={(event) => setMapWarehouse(event.target.value)}
                aria-label="Lọc sơ đồ theo kho"
                className="h-8 max-w-32 border border-slate-400 bg-white px-2 text-[11px] text-slate-700"
              >
                <option value="">Tất cả kho</option>
                {warehouseOptions.map((warehouseCode) => (
                  <option key={warehouseCode} value={warehouseCode}>{warehouseCode}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                void fetchData(inventoryPage, rollSearch);
                if (activeTransferTab === 'shelf' && selectedShelf) {
                  void loadShelfRolls(selectedShelf, shelfRollPage, true, selectedShelfLocation);
                }
              }}
              disabled={fetching}
              className="flex h-8 shrink-0 items-center gap-1 border border-slate-400 bg-gradient-to-b from-white to-slate-200 px-2 text-[11px] font-semibold text-slate-800 hover:to-slate-300 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${fetching ? 'animate-spin' : ''}`} /> Làm mới
            </button>
          </div>
        </div>

        {activeTransferTab === 'map' ? (
          <div className="space-y-2 p-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-1.5">
              <p className="text-[10px] text-slate-600">Bấm ô vị trí để chọn điểm chuyển và xem cuộn tại đó; nhấp đúp ô để mở tab Xem kệ.</p>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                <span className="border border-slate-400 bg-white px-2 py-1 text-slate-700">{mapShelfGroups.length} kệ</span>
                <span className="border border-slate-400 bg-white px-2 py-1 text-slate-700">{mapPositionCount} vị trí</span>
                <span className="border border-blue-300 bg-blue-50 px-2 py-1 text-blue-700">{mapOccupiedCount} vị trí có cuộn</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-y border-slate-300 bg-white px-2 py-1.5 text-[10px] text-slate-600">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-emerald-300 bg-emerald-50" /> Chưa có cuộn</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-blue-300 bg-blue-50" /> Đang có cuộn</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-amber-300 bg-amber-50" /> Vị trí cuộn đang chọn</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-indigo-500 bg-indigo-600" /> Vị trí chuyển đến</span>
            </div>

            {fetching && !locations.length ? (
              <p className="border border-dashed border-slate-400 bg-white py-8 text-center text-xs text-slate-400">Đang tải sơ đồ vị trí...</p>
            ) : mapShelfGroups.length === 0 ? (
              <p className="border border-dashed border-slate-400 bg-white py-8 text-center text-xs text-slate-400">
                {shelves.length ? 'Không tìm thấy kệ hoặc vị trí phù hợp.' : 'Chưa có kệ đang hoạt động trong danh mục.'}
              </p>
            ) : (
              <div className="max-h-[60vh] space-y-4 overflow-auto pr-1">
                {warehouseOptions
                  .filter((warehouseCode) => !mapWarehouse || warehouseCode === mapWarehouse)
                  .map((warehouseCode) => {
                    const warehouseShelves = mapShelfGroups.filter((shelf) => shelf.warehouse_code === warehouseCode);
                    if (!warehouseShelves.length) return null;
                    return (
                      <div key={warehouseCode} className="space-y-3">
                        <h3 className="sticky top-0 z-10 flex items-center gap-1.5 border border-slate-400 bg-gradient-to-b from-white to-slate-200 px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
                          <Boxes className="h-3.5 w-3.5 text-slate-500" /> Kho {warehouseCode}
                        </h3>
                        <div className="grid gap-2 2xl:grid-cols-2">
                          {warehouseShelves.map((shelf) => (
                            <article key={shelf.shelf_id} className="min-w-0 border border-slate-400 bg-white p-2">
                              <div
                                title="Nhấp đúp để xem các cuộn trong kệ"
                                onClick={() => previewShelfRolls(shelf)}
                                onDoubleClick={() => openShelfRolls(shelf)}
                                className="mb-2 flex cursor-pointer items-center justify-between gap-2 border-b border-slate-200 pb-1.5"
                              >
                                <div className="min-w-0">
                                  <h4 className="truncate text-xs font-bold text-slate-800">
                                    Kệ {shelf.shelf_code}{shelf.shelf_name ? ` · ${shelf.shelf_name}` : ''}
                                  </h4>
                                  <p className="text-[10px] text-slate-500">{shelf.locations.length} vị trí hiển thị</p>
                                </div>
                                <span className="shrink-0 border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600">
                                  {shelf.locations.filter((location) => Number(location.roll_count || 0) > 0).length} có cuộn
                                </span>
                              </div>

                              {shelf.locations.length === 0 ? (
                                <p className="border border-dashed border-slate-300 bg-slate-50 px-2 py-3 text-center text-[11px] text-slate-400">
                                  Kệ chưa có vị trí đang hoạt động.
                                </p>
                              ) : (
                                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
                                  {shelf.locations.map((location) => {
                                    const isTarget = newLocationId === String(location.location_id);
                                    const isSource = Boolean(selectedRoll && Number(selectedRoll.location_id) === location.location_id);
                                    const rollCount = Number(location.roll_count || 0);
                                    const positionDetails = [
                                      location.floor_number && (/^tầng\b/i.test(location.floor_number.trim()) ? location.floor_number.trim() : `Tầng ${location.floor_number}`),
                                      location.side && (/^bên\b/i.test(location.side.trim()) ? location.side.trim() : `Bên ${location.side}`),
                                    ].filter(Boolean).join(' · ');
                                    const locationStyle = isTarget
                                      ? 'border-indigo-500 bg-indigo-600 text-white ring-2 ring-indigo-200'
                                      : isSource
                                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                                        : rollCount > 0
                                          ? 'border-blue-200 bg-blue-50 text-blue-900 hover:border-blue-400'
                                          : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:border-emerald-400';
                                    return (
                                      <button
                                        key={location.location_id}
                                        type="button"
                                        disabled={loading}
                                        onClick={() => {
                                          setMessage(null);
                                          if (!isSource) setNewLocationId(String(location.location_id));
                                          previewShelfRolls(shelf, location);
                                        }}
                                        onDoubleClick={() => openShelfRolls(shelf, location)}
                                        aria-pressed={isTarget}
                                        title={isSource
                                          ? 'Đây là vị trí hiện tại; bấm để xem cuộn tại vị trí này, nhấp đúp để mở tab Xem kệ'
                                          : `Chọn ${location.location_code} làm vị trí chuyển đến; nhấp đúp để mở danh sách cuộn tại vị trí này`}
                                        className={`min-h-[68px] min-w-0 border p-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-70 ${locationStyle}`}
                                      >
                                        <span className="flex items-start justify-between gap-1">
                                          <span className="truncate text-xs font-bold">{location.location_code}</span>
                                          {isSource
                                            ? <MapPin className="h-3.5 w-3.5 shrink-0" />
                                            : <span className="shrink-0 text-[10px]">{rollCount} cuộn</span>}
                                        </span>
                                        <span className={`mt-2 block truncate text-[10px] ${isTarget ? 'text-indigo-100' : 'opacity-75'}`}>
                                          {positionDetails || (rollCount ? 'Đang có tồn kho' : 'Chưa có cuộn')}
                                        </span>
                                        {isTarget && <span className="mt-1 block text-[9px] font-semibold uppercase">Đang chọn điểm đến</span>}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </article>
                          ))}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
            <p className="border-t border-slate-400 bg-white px-2 py-1.5 text-[10px] text-slate-600">
              Đây là sơ đồ logic theo kho → kệ → vị trí (tầng/bên/mã), không phải bản vẽ theo tỷ lệ; hệ thống hiện chưa lưu tọa độ hoặc lối đi thực tế.
              Vị trí có cuộn vẫn có thể được chọn vì dữ liệu hiện chưa cấu hình sức chứa tối đa.
            </p>
          </div>
        ) : activeTransferTab === 'history' ? (
          filteredHistory.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              {history.length ? 'Không tìm thấy giao dịch phù hợp.' : 'Chưa có lịch sử chuyển vị trí kệ.'}
            </p>
          ) : (
            <div className="max-h-[65vh] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-400 bg-slate-100 font-semibold text-slate-700">
                  <tr>
                    <th className="px-2 py-2">Mã GD</th>
                    <th className="px-2 py-2">Mã cuộn</th>
                    <th className="px-2 py-2">Tên vải</th>
                    <th className="px-2 py-2 text-center">Kệ cũ</th>
                    <th className="px-2 py-2 text-center">Kệ mới</th>
                    <th className="px-2 py-2">Ghi chú</th>
                    <th className="px-2 py-2 text-center">Thời gian</th>
                    <th className="px-2 py-2 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredHistory.map((item) => (
                    <tr key={item.trans_id} className="hover:bg-slate-50">
                      <td className="px-2 py-1.5 font-semibold text-slate-900">#{item.trans_id}</td>
                      <td className="px-2 py-1.5 font-medium text-blue-700">{item.roll_code}</td>
                      <td className="px-2 py-1.5 text-slate-700">{item.fabric_name}</td>
                      <td className="px-2 py-1.5 text-center text-slate-600">{item.from_location || 'Chưa có'}</td>
                      <td className="px-2 py-1.5 text-center font-semibold text-emerald-700">{item.to_location}</td>
                      <td className="px-2 py-1.5 text-slate-600">{item.note || '-'}</td>
                      <td className="px-2 py-1.5 text-center text-slate-500">
                        {new Date(item.transaction_date).toLocaleDateString('vi-VN')}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => startEditingTransfer(item)}
                          disabled={savingTransferId !== null || !locations.length}
                          className="inline-flex h-7 w-7 items-center justify-center border border-slate-300 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                          title="Sửa giao dịch điều chuyển"
                          aria-label={`Sửa giao dịch ${item.trans_id}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="p-3">
            {selectedShelf ? (
              <div className="border border-slate-300 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-50 px-3 py-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">
                      Kho {selectedShelf.warehouse_code} / Kệ {selectedShelf.shelf_code}
                      {selectedShelf.shelf_name ? ` · ${selectedShelf.shelf_name}` : ''}
                      {selectedShelfLocation ? ` / Vị trí ${selectedShelfLocation.location_code}` : ''}
                    </h3>
                    <p className="text-[10px] text-slate-500">
                      {shelfRollTotal} cuộn {selectedShelfLocation ? 'tại vị trí này' : 'trong kệ'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTransferTab('map')}
                    className="h-7 border border-slate-400 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Quay lại sơ đồ
                  </button>
                </div>

                {shelfRollsLoading ? (
                  <p className="py-8 text-center text-xs text-slate-500">Đang tải cuộn trong kệ...</p>
                ) : shelfRollsError ? (
                  <p role="alert" className="px-3 py-6 text-center text-xs text-rose-700">{shelfRollsError}</p>
                ) : shelfRolls.length === 0 ? (
                  <p className="px-3 py-8 text-center text-xs text-slate-500">
                    {selectedShelfLocation ? 'Vị trí này chưa có cuộn.' : 'Kệ này chưa có cuộn.'}
                  </p>
                ) : (
                  <>
                    <div className="max-h-[55vh] overflow-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 border-b border-slate-300 bg-slate-100 font-semibold text-slate-700">
                          <tr>
                            <th className="px-3 py-2">Mã cuộn</th>
                            <th className="px-3 py-2">Tên vải</th>
                            <th className="px-3 py-2 text-center">Vị trí</th>
                            <th className="px-3 py-2 text-right">Số lượng còn</th>
                            <th className="px-3 py-2">Đơn vị</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {shelfRolls.map((roll) => (
                            <tr key={roll.roll_id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-semibold text-blue-700">{roll.roll_code}</td>
                              <td className="px-3 py-2 text-slate-700">{roll.fabric_name || 'Vải'}</td>
                              <td className="px-3 py-2 text-center text-slate-600">{roll.location_name || '-'}</td>
                              <td className="px-3 py-2 text-right font-medium text-slate-800">{roll.quantity_remaining}</td>
                              <td className="px-3 py-2 text-slate-600">{roll.unit_name || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {shelfRollPageCount > 1 && (
                      <div className="flex items-center justify-end gap-2 border-t border-slate-300 bg-slate-50 px-3 py-2 text-[10px] text-slate-600">
                        <span>Trang {shelfRollPage}/{shelfRollPageCount}</span>
                        <button
                          type="button"
                          aria-label="Trang cuộn trước"
                          disabled={shelfRollsLoading || shelfRollPage <= 1}
                          onClick={() => void loadShelfRolls(selectedShelf, shelfRollPage - 1, true, selectedShelfLocation)}
                          className="h-7 border border-slate-400 bg-white px-2 disabled:opacity-50"
                        >
                          Trước
                        </button>
                        <button
                          type="button"
                          aria-label="Trang cuộn sau"
                          disabled={shelfRollsLoading || shelfRollPage >= shelfRollPageCount}
                          onClick={() => void loadShelfRolls(selectedShelf, shelfRollPage + 1, true, selectedShelfLocation)}
                          className="h-7 border border-slate-400 bg-white px-2 disabled:opacity-50"
                        >
                          Sau
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <p className="border border-dashed border-slate-300 bg-white py-8 text-center text-xs text-slate-500">
                Nhấp đúp vào tên kệ trong sơ đồ để xem các cuộn trong kệ đó.
              </p>
            )}
          </div>
        )}
      </section>
      </div>

    {editingTransfer && (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSaveTransfer();
        }}
        className="my-8 w-full max-w-2xl space-y-4 rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Sửa giao dịch điều chuyển</h2>
            <p className="mt-1 text-xs text-slate-500">Mã giao dịch #{editingTransfer.trans_id}; ngày điều chuyển không thay đổi.</p>
          </div>
          <button
            type="button"
            onClick={() => setEditingTransfer(null)}
            disabled={savingTransferId === editingTransfer.trans_id}
            aria-label="Đóng"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <label className="block space-y-1 text-xs font-semibold text-slate-700">
          Vị trí kệ mới <span className="text-rose-500">*</span>
          <select
            required
            value={editingTransfer.to_location_id}
            onChange={(event) => setEditingTransfer({ ...editingTransfer, to_location_id: event.target.value })}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal"
          >
            <option value="">Chọn vị trí</option>
            {locations.map((location) => (
              <option key={location.location_id} value={location.location_id}>
                {location.location_code} ({location.location_name || 'Kệ kho'})
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-semibold text-slate-700">
          Ghi chú
          <textarea
            rows={3}
            maxLength={1000}
            value={editingTransfer.note}
            onChange={(event) => setEditingTransfer({ ...editingTransfer, note: event.target.value })}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal"
          />
        </label>
        {message?.type === 'error' && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{message.text}</p>
        )}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setEditingTransfer(null)}
            disabled={savingTransferId === editingTransfer.trans_id}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={savingTransferId === editingTransfer.trans_id || !editingTransfer.to_location_id}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {savingTransferId === editingTransfer.trans_id ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </div>
    )}
    {noteEditorOpen && noteEditorPosition && typeof document !== 'undefined' && createPortal(
      <div
        id="transfer-note-editor"
        ref={noteEditorRef}
        role="dialog"
        aria-label="Ghi chú điều chuyển"
        className="fixed z-[1100] rounded-md border border-blue-500 bg-white p-2 shadow-xl"
        style={{
          top: noteEditorPosition.top,
          left: noteEditorPosition.left,
          width: noteEditorPosition.width,
        }}
      >
        <div className="mb-1 text-xs font-semibold text-slate-700">Ghi chú điều chuyển</div>
        <textarea
          ref={noteTextareaRef}
          aria-label="Nội dung ghi chú điều chuyển"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => {
            window.setTimeout(() => {
              const activeElement = document.activeElement;
              const anchor = document.getElementById('transfer-note-input');
              if (!noteEditorRef.current?.contains(activeElement) && !anchor?.contains(activeElement)) {
                setNoteEditorOpen(false);
              }
            }, 0);
          }}
          rows={5}
          className="w-full resize-y rounded border border-slate-300 px-2 py-1.5 text-sm leading-5 text-slate-900 focus:border-blue-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
        />
      </div>,
      document.body,
    )}
    </div>
  );
}