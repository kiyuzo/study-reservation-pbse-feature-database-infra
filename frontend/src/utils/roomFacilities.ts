import type { Room } from '../types';

export interface AmenityOption {
  id: string;
  label: string;
  icon: string;
}

export const AMENITY_OPTIONS: AmenityOption[] = [
  { id: 'power', label: 'Power Outlets', icon: '⚡' },
  { id: 'wifi', label: 'High-Speed WiFi', icon: '📶' },
  { id: 'screen', label: 'Presentation Screen', icon: '🖥️' },
  { id: 'whiteboard', label: 'Whiteboard', icon: '📋' },
  { id: 'vc', label: 'Video Conference Pod', icon: '🎥' },
  { id: 'soundproof', label: 'Soundproof Acoustic Walls', icon: '🔇' }
];

export const DEFAULT_ROOM_AMENITIES = ['power', 'wifi', 'screen'];

export interface ManagedRoom extends Room {
  amenities: string[];
  underMaintenance: boolean;
  isCustom?: boolean;
}

interface RoomOverride {
  location?: string;
  capacity?: number;
  amenities?: string[];
  underMaintenance?: boolean;
}

interface StaffRoomState {
  customRooms: ManagedRoom[];
  overrides: Record<string, RoomOverride>;
}

const STORAGE_KEY = 'studyres.staff.rooms.v1';

function loadState(): StaffRoomState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { customRooms: [], overrides: {} };
    const parsed = JSON.parse(raw) as Partial<StaffRoomState>;
    return {
      customRooms: Array.isArray(parsed.customRooms) ? parsed.customRooms : [],
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {}
    };
  } catch {
    return { customRooms: [], overrides: {} };
  }
}

function saveState(state: StaffRoomState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function mergeRoomsWithStaffConfig(apiRooms: Room[]): ManagedRoom[] {
  const state = loadState();
  const seen = new Set<string>();
  const result: ManagedRoom[] = [];

  for (const room of apiRooms) {
    seen.add(room.id);
    const ov = state.overrides[room.id] || {};
    result.push({
      ...room,
      location: ov.location ?? room.location,
      capacity: ov.capacity ?? room.capacity,
      amenities: ov.amenities ?? DEFAULT_ROOM_AMENITIES,
      underMaintenance: Boolean(ov.underMaintenance),
      isCustom: false
    });
  }

  for (const custom of state.customRooms) {
    if (seen.has(custom.id)) continue;
    const ov = state.overrides[custom.id] || {};
    result.push({
      ...custom,
      location: ov.location ?? custom.location,
      capacity: ov.capacity ?? custom.capacity,
      amenities: ov.amenities ?? custom.amenities ?? DEFAULT_ROOM_AMENITIES,
      underMaintenance: ov.underMaintenance ?? Boolean(custom.underMaintenance),
      isCustom: true
    });
  }

  return result;
}

export function findManagedRoomById(roomId: string, apiRoom?: Room | null): ManagedRoom | null {
  const state = loadState();
  if (apiRoom) {
    const ov = state.overrides[apiRoom.id] || {};
    return {
      ...apiRoom,
      location: ov.location ?? apiRoom.location,
      capacity: ov.capacity ?? apiRoom.capacity,
      amenities: ov.amenities ?? DEFAULT_ROOM_AMENITIES,
      underMaintenance: Boolean(ov.underMaintenance),
      isCustom: false
    };
  }
  const custom = state.customRooms.find((r) => r.id === roomId);
  if (!custom) return null;
  const ov = state.overrides[custom.id] || {};
  return {
    ...custom,
    location: ov.location ?? custom.location,
    capacity: ov.capacity ?? custom.capacity,
    amenities: ov.amenities ?? custom.amenities ?? DEFAULT_ROOM_AMENITIES,
    underMaintenance: ov.underMaintenance ?? Boolean(custom.underMaintenance),
    isCustom: true
  };
}

export function addStaffRoom(room: Omit<ManagedRoom, 'createdAt' | 'isCustom'>): ManagedRoom {
  const state = loadState();
  const created: ManagedRoom = {
    ...room,
    createdAt: new Date().toISOString(),
    isCustom: true
  };
  state.customRooms = [...state.customRooms.filter((r) => r.id !== created.id), created];
  saveState(state);
  return created;
}

export function updateRoomConfig(roomId: string, patch: RoomOverride): void {
  const state = loadState();
  state.overrides[roomId] = {
    ...(state.overrides[roomId] || {}),
    ...patch
  };
  saveState(state);
}

export function getAmenityMeta(id: string): AmenityOption {
  return AMENITY_OPTIONS.find((a) => a.id === id) || { id, label: id, icon: '•' };
}
