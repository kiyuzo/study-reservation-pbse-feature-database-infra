import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import {
  fetchRooms,
  getResourceEtag,
  getLastSyncTime
} from '../api/client';
import type { Room } from '../types';
import { CardSkeleton } from '../components/LoadingSkeleton';
import { Modal } from '../components/Modal';
import {
  AMENITY_OPTIONS,
  mergeRoomsWithStaffConfig,
  addStaffRoom,
  updateRoomConfig,
  getAmenityMeta,
  type ManagedRoom
} from '../utils/roomFacilities';
import {
  Users,
  MapPin,
  Search,
  RefreshCw,
  Clock,
  Plus,
  Settings,
  Calendar,
  AlertTriangle
} from 'lucide-react';

interface RoomsProps {
  onNavigate: (tab: string, entityId?: string) => void;
}

export const Rooms: React.FC<RoomsProps> = ({ onNavigate }) => {
  const {
    activePersonaKey,
    hasScope,
    loading: authLoading
  } = useAuth();

  const isStaff = hasScope('admin:manage');
  const { showSuccess, showError } = useToast();

  const [apiRooms, setApiRooms] = useState<Room[]>([]);
  const [configVersion, setConfigVersion] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  // Staff Add Room modal state
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [newRoomName, setNewRoomName] = useState<string>('');
  const [newRoomId, setNewRoomId] = useState<string>('');
  const [newRoomCapacity, setNewRoomCapacity] = useState<number>(4);
  const [newRoomLocation, setNewRoomLocation] = useState<string>('Library Floor 2 - Collaborative Commons');
  const [newRoomAmenities, setNewRoomAmenities] = useState<string[]>(['power', 'wifi', 'screen', 'whiteboard']);
  const [newRoomStatus, setNewRoomStatus] = useState<'operational' | 'maintenance'>('operational');

  // Staff Configure Room modal state
  const [configRoom, setConfigRoom] = useState<ManagedRoom | null>(null);
  const [editLocation, setEditLocation] = useState<string>('');
  const [editCapacity, setEditCapacity] = useState<number>(4);
  const [editAmenities, setEditAmenities] = useState<string[]>([]);
  const [editMaintenance, setEditMaintenance] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [capacityFilter, setCapacityFilter] =
    useState<string>('all');

  // ============================================================
  // ETag Polling & Sync State
  // ============================================================

  const [lastSyncTime, setLastSyncTime] =
    useState<Date | null>(
      () => getLastSyncTime('/v1/rooms')
    );

  const [currentEtag, setCurrentEtag] =
    useState<string | null>(
      () => getResourceEtag('/v1/rooms')
    );

  const [isStale, setIsStale] =
    useState<boolean>(false);

  const [isPolling, setIsPolling] =
    useState<boolean>(false);

  const isFetchingRef =
    useRef<boolean>(false);

  // ============================================================
  // Load Rooms
  // ============================================================

  const loadRooms = useCallback(async (
    isBackground = false
  ) => {
    if (isFetchingRef.current) {
      return;
    }

    isFetchingRef.current = true;

    if (!isBackground) {
      setLoading(true);
    } else {
      setIsPolling(true);
    }

    try {
      const data = await fetchRooms();

      setApiRooms(data);
      setLastSyncTime(new Date());

      setCurrentEtag(
        getResourceEtag('/v1/rooms')
      );

      setIsStale(false);
    } catch (err: unknown) {
      if (isBackground) {
        setIsStale(true);
      } else {
        showError(err as Error);
      }
    } finally {
      setLoading(false);
      setIsPolling(false);
      isFetchingRef.current = false;
    }
  }, [showError]);

  // ============================================================
  // Initial Load + Background Polling
  // ============================================================

  useEffect(() => {
    if (authLoading) {
      return;
    }

    loadRooms(false);

    // Poll every 12 seconds
    const interval = setInterval(() => {
      loadRooms(true);
    }, 12000);

    return () => {
      clearInterval(interval);
    };
  }, [activePersonaKey, authLoading, loadRooms]);

  // ============================================================
  // Staff Facility Actions
  // ============================================================

  const rooms: ManagedRoom[] = React.useMemo(
    () => mergeRoomsWithStaffConfig(apiRooms),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiRooms, configVersion]
  );

  const underMaintenanceCount = rooms.filter((r) => r.underMaintenance).length;

  const openAddModal = () => {
    const suffix = Math.random().toString(36).slice(2, 6);
    setNewRoomName('');
    setNewRoomId(`rm_room_${suffix}`);
    setNewRoomCapacity(4);
    setNewRoomLocation('Library Floor 2 - Collaborative Commons');
    setNewRoomAmenities(['power', 'wifi', 'screen', 'whiteboard']);
    setNewRoomStatus('operational');
    setAddModalOpen(true);
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const id = newRoomId.trim() || `rm_${Math.random().toString(36).slice(2, 8)}`;
    addStaffRoom({
      id,
      name: newRoomName.trim(),
      capacity: Number(newRoomCapacity),
      location: newRoomLocation.trim(),
      amenities: newRoomAmenities,
      underMaintenance: newRoomStatus === 'maintenance'
    });
    setConfigVersion((v) => v + 1);
    setAddModalOpen(false);
    showSuccess('Study Room Registered', `${newRoomName.trim()} (${id}) is now available.`);
  };

  const openConfigModal = (room: ManagedRoom) => {
    setConfigRoom(room);
    setEditLocation(room.location);
    setEditCapacity(room.capacity);
    setEditAmenities(room.amenities);
    setEditMaintenance(room.underMaintenance);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configRoom) return;
    updateRoomConfig(configRoom.id, {
      location: editLocation.trim(),
      capacity: Number(editCapacity),
      amenities: editAmenities,
      underMaintenance: editMaintenance
    });
    setConfigVersion((v) => v + 1);
    showSuccess('Room Configuration Saved', `${configRoom.name} (${configRoom.id}) has been updated.`);
    setConfigRoom(null);
  };

  const handleToggleMaintenance = (room: ManagedRoom) => {
    const nextVal = !room.underMaintenance;
    updateRoomConfig(room.id, { underMaintenance: nextVal });
    setConfigVersion((v) => v + 1);
    if (nextVal) {
      showSuccess('Room Marked Under Maintenance', `Room ${room.id} is temporarily closed for reservations.`);
    } else {
      showSuccess('Room Marked Operational', `Room ${room.id} is now open for reservations.`);
    }
  };

  const toggleAmenity = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  // ============================================================
  // Search + Capacity Filter
  // ============================================================

  const filteredRooms = rooms.filter((room) => {
    const query = searchQuery.toLowerCase();

    const matchesSearch =
      room.name.toLowerCase().includes(query) ||
      room.location.toLowerCase().includes(query) ||
      room.id.toLowerCase().includes(query);

    const matchesCapacity =
      capacityFilter === 'all' ||
      (
        capacityFilter === 'small' &&
        room.capacity <= 2
      ) ||
      (
        capacityFilter === 'medium' &&
        room.capacity > 2 &&
        room.capacity <= 4
      ) ||
      (
        capacityFilter === 'large' &&
        room.capacity > 4
      );

    return matchesSearch && matchesCapacity;
  });

  // ============================================================
  // Render
  // ============================================================

  return (
    <div>

      {/* ========================================================
          PAGE HEADER
      ======================================================== */}

      <div
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className="page-title" style={{ marginBottom: 0 }}>
              {isStaff ? 'Study Room Facility Operations' : 'Study Rooms & Pods'}
            </h1>
            {isStaff && (
              <span
                className="badge"
                style={{
                  background: '#059669',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.7rem',
                  letterSpacing: '0.04em'
                }}
              >
                STAFF FACILITY PORTAL
              </span>
            )}
          </div>

          <p className="page-subtitle">
            {isStaff
              ? 'Library Staff Control: Register new study rooms, adjust seating capacities, configure amenities, and manage maintenance states.'
              : 'Browse quiet, group, and presentation study spaces available in the library.'}
          </p>
        </div>

        {/* ======================================================
            ETag Sync Status
        ====================================================== */}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap'
          }}
        >
          {isStaff && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openAddModal}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={16} />
              Add New Study Room
            </button>
          )}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '0.82rem',
              fontWeight: 500,
              background: isStale
                ? 'rgba(234, 88, 12, 0.12)'
                : 'rgba(16, 185, 129, 0.12)',
              color: isStale
                ? '#ea580c'
                : '#059669',
              border: `1px solid ${
                isStale
                  ? 'rgba(234, 88, 12, 0.25)'
                  : 'rgba(16, 185, 129, 0.25)'
              }`
            }}
          >
            {isStale ? (
              <>
                <Clock size={14} />

                <span>
                  Showing data from{' '}
                  {lastSyncTime
                    ? lastSyncTime.toLocaleTimeString(
                        [],
                        {
                          hour: '2-digit',
                          minute: '2-digit'
                        }
                      )
                    : 'earlier'}
                  {' · Reconnecting...'}
                </span>
              </>
            ) : (
              <>
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: '#10b981',
                    display: 'inline-block',
                    boxShadow:
                      '0 0 0 2px rgba(16, 185, 129, 0.3)'
                  }}
                />

                <span>
                  {lastSyncTime
                    ? `Updated ${lastSyncTime.toLocaleTimeString(
                        [],
                        {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit'
                        }
                      )}`
                    : 'Updated just now'}

                  {currentEtag &&
                    ` · ETag: ${currentEtag
                      .replace(/^W\//, '')
                      .slice(0, 12)}...`}
                </span>
              </>
            )}
          </div>

          <button
            className="btn btn-sm btn-outline"
            onClick={() => loadRooms(true)}
            disabled={isPolling}
            title="Poll collection using ETag (If-None-Match)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              height: '34px'
            }}
          >
            <RefreshCw
              size={14}
              style={{
                animation: isPolling
                  ? 'spin 1s linear infinite'
                  : 'none'
              }}
            />

            <span>
              {isPolling
                ? 'Polling...'
                : 'Sync Now'}
            </span>
          </button>
        </div>
      </div>

      {/* ========================================================
          SEARCH + FILTER
      ======================================================== */}

      <div
        className="card"
        style={{
          marginBottom: '28px',
          padding: '16px 20px',
          display: 'flex',
          gap: '16px',
          alignItems: 'center',
          flexWrap: 'wrap'
        }}
      >
        {/* Search */}

        <div
          style={{
            position: 'relative',
            flex: '1 1 240px'
          }}
        >
          <Search
            size={18}
            style={{
              position: 'absolute',
              left: '12px',
              top: '12px',
              color: 'var(--text-muted)'
            }}
          />

          <input
            type="text"
            className="form-input"
            style={{
              paddingLeft: '38px'
            }}
            placeholder={isStaff ? 'Search by room name, wing, or ID...' : 'Search by room name or wing...'}
            value={searchQuery}
            onChange={(e) =>
              setSearchQuery(e.target.value)
            }
          />
        </div>

        {/* Capacity */}

        <div
          style={{
            display: 'flex',
            gap: '8px',
            alignItems: 'center'
          }}
        >
          <span
            style={{
              fontSize: '0.85rem',
              fontWeight: 600,
              color: 'var(--text-muted)'
            }}
          >
            Capacity:
          </span>

          <select
            className="form-select"
            style={{
              width: 'auto',
              padding: '8px 12px'
            }}
            value={capacityFilter}
            onChange={(e) =>
              setCapacityFilter(e.target.value)
            }
          >
            <option value="all">
              All Sizes
            </option>

            <option value="small">
              Small Pod (1–2 persons)
            </option>

            <option value="medium">
              Medium Room (3–4 persons)
            </option>

            <option value="large">
              Large Group (5+ persons)
            </option>
          </select>
        </div>

        {isStaff && (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>
            Total Facilities: <strong style={{ color: 'var(--primary-900)' }}>{rooms.length}</strong>
            {' · '}
            Under Maintenance:{' '}
            <strong style={{ color: underMaintenanceCount > 0 ? '#dc2626' : 'var(--primary-900)' }}>
              {underMaintenanceCount}
            </strong>
          </div>
        )}
      </div>

      {/* ========================================================
          ROOMS
      ======================================================== */}

      {loading ? (
        <div className="grid-3">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="empty-state">
          <Search className="empty-icon" />

          <h3
            style={{
              fontSize: '1.1rem',
              fontWeight: 700,
              marginBottom: '6px'
            }}
          >
            No Rooms Match Your Search
          </h3>

          <p
            style={{
              color: 'var(--text-muted)',
              fontSize: '0.9rem'
            }}
          >
            Try clearing the search query or
            capacity filter.
          </p>
        </div>
      ) : (
        <div className="grid-3">

          {filteredRooms.map((room) => (
            <div
              key={room.id}
              className="card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                height: '100%'
              }}
            >

              {/* ==================================================
                  ROOM HEADER
              ================================================== */}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  marginBottom: '12px'
                }}
              >
                <div>
                  <h3
                    style={{
                      fontSize: '1.2rem',
                      fontWeight: 800,
                      color: 'var(--primary-900)'
                    }}
                  >
                    {room.name}
                  </h3>

                  <span
                    className="font-mono"
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-dim)'
                    }}
                  >
                    {room.id}
                  </span>
                </div>

                <span className="badge badge-scope">
                  <Users size={12} />

                  {room.capacity} seats
                </span>
              </div>

              {/* ==================================================
                  LOCATION
              ================================================== */}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.85rem',
                  color: 'var(--text-muted)',
                  marginBottom: '16px'
                }}
              >
                <MapPin size={15} />

                <span>
                  {room.location}
                </span>
              </div>

              {/* ==================================================
                  AMENITIES
              ================================================== */}

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '6px',
                  marginBottom: '20px'
                }}
              >
                {room.amenities.map((aId) => {
                  const meta = getAmenityMeta(aId);
                  return (
                    <span
                      key={aId}
                      style={{
                        fontSize: '0.75rem',
                        padding: '2px 8px',
                        background: 'var(--bg-subtle)',
                        borderRadius: '4px',
                        color: 'var(--text-muted)'
                      }}
                    >
                      {meta.icon} {meta.label}
                    </span>
                  );
                })}
              </div>

              {!isStaff && room.underMaintenance && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#dc2626',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    marginBottom: '14px'
                  }}
                >
                  <AlertTriangle size={14} />
                  Under Maintenance
                </div>
              )}

              {/* ==================================================
                  NAVIGATION / STAFF CONTROLS
              ================================================== */}

              {isStaff ? (
                <div
                  style={{
                    marginTop: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    paddingTop: '16px',
                    borderTop: '1px solid var(--border)'
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ width: '100%' }}
                    onClick={() => openConfigModal(room)}
                  >
                    <Settings size={15} />
                    Configure Room
                  </button>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => onNavigate('reservations')}
                    >
                      <Calendar size={15} />
                      Bookings
                    </button>

                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => onNavigate('room-detail', room.id)}
                    >
                      Details
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingTop: '10px',
                      marginTop: '4px',
                      borderTop: '1px solid var(--border)',
                      fontSize: '0.82rem'
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontWeight: 600,
                        color: room.underMaintenance ? '#dc2626' : '#059669'
                      }}
                    >
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          background: room.underMaintenance ? '#dc2626' : '#10b981',
                          display: 'inline-block'
                        }}
                      />
                      {room.underMaintenance ? 'Under Maintenance' : 'Operational'}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleToggleMaintenance(room)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: '0.82rem',
                        color: room.underMaintenance ? '#059669' : '#ea580c',
                        padding: 0
                      }}
                    >
                      {room.underMaintenance ? 'Set Operational' : 'Mark Maintenance'}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    marginTop: 'auto',
                    display: 'flex',
                    gap: '8px',
                    paddingTop: '16px',
                    borderTop:
                      '1px solid var(--border)'
                  }}
                >
                  <button
                    className="btn btn-primary"
                    style={{
                      flex: 1
                    }}
                    disabled={room.underMaintenance}
                    onClick={() =>
                      onNavigate(
                        'room-detail',
                        room.id
                      )
                    }
                  >
                    {room.underMaintenance ? 'Unavailable' : 'Reserve Space'}
                  </button>

                  <button
                    className="btn btn-outline"
                    onClick={() =>
                      onNavigate(
                        'room-detail',
                        room.id
                      )
                    }
                  >
                    Details
                  </button>
                </div>
              )}

            </div>
          ))}

        </div>
      )}

      {/* Staff Add New Study Room Modal */}
      {isStaff && (
        <Modal
          isOpen={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          title="Register New Study Room (Staff Portal)"
        >
          <form onSubmit={handleAddRoom} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                borderRadius: '8px',
                padding: '10px 14px',
                fontSize: '0.84rem',
                color: '#065f46'
              }}
            >
              <strong>Staff Facility Authority:</strong> Register a new study room or focus pod. Once added,
              students can browse and book this space in real-time.
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="addRoomName">Room Name *</label>
              <input
                id="addRoomName"
                type="text"
                className="form-input"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="e.g., Focus Pod Delta, Collaborative Lab 3"
                required
                minLength={2}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="addRoomId">Room Identifier (ID) *</label>
              <input
                id="addRoomId"
                type="text"
                className="form-input"
                value={newRoomId}
                onChange={(e) => setNewRoomId(e.target.value)}
                placeholder="rm_pod_delta"
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="addRoomCap">Seating Capacity *</label>
                <input
                  id="addRoomCap"
                  type="number"
                  className="form-input"
                  value={newRoomCapacity}
                  onChange={(e) => setNewRoomCapacity(Number(e.target.value))}
                  min={1}
                  max={100}
                  required
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="addRoomLoc">Location / Wing *</label>
                <input
                  id="addRoomLoc"
                  type="text"
                  className="form-input"
                  value={newRoomLocation}
                  onChange={(e) => setNewRoomLocation(e.target.value)}
                  placeholder="e.g., Wing B"
                  required
                />
              </div>
            </div>

            <div>
              <span className="form-label">Amenities &amp; Equipment</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                {AMENITY_OPTIONS.map((a) => (
                  <label
                    key={a.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '0.84rem',
                      padding: '8px 10px',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={newRoomAmenities.includes(a.id)}
                      onChange={() => toggleAmenity(newRoomAmenities, setNewRoomAmenities, a.id)}
                    />
                    <span>{a.icon} {a.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="addRoomStatus">Initial Status</label>
              <select
                id="addRoomStatus"
                className="form-select"
                value={newRoomStatus}
                onChange={(e) => setNewRoomStatus(e.target.value as 'operational' | 'maintenance')}
              >
                <option value="operational">Operational (Open for Student Booking)</option>
                <option value="maintenance">Under Maintenance (Temporarily Closed)</option>
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button type="button" className="btn btn-outline" onClick={() => setAddModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Create Study Room
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Staff Configure Room Modal */}
      {isStaff && configRoom && (
        <Modal
          isOpen={true}
          onClose={() => setConfigRoom(null)}
          title={`Configure ${configRoom.name} (${configRoom.id})`}
        >
          <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="editLoc">Location / Wing *</label>
                <input
                  id="editLoc"
                  type="text"
                  className="form-input"
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  required
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="editCap">Seating Capacity *</label>
                <input
                  id="editCap"
                  type="number"
                  className="form-input"
                  value={editCapacity}
                  onChange={(e) => setEditCapacity(Number(e.target.value))}
                  min={1}
                  max={100}
                  required
                />
              </div>
            </div>

            <div>
              <span className="form-label">Amenities &amp; Equipment</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                {AMENITY_OPTIONS.map((a) => (
                  <label
                    key={a.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '0.84rem',
                      padding: '8px 10px',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={editAmenities.includes(a.id)}
                      onChange={() => toggleAmenity(editAmenities, setEditAmenities, a.id)}
                    />
                    <span>{a.icon} {a.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid rgba(234, 88, 12, 0.35)',
                background: 'rgba(234, 88, 12, 0.06)',
                cursor: 'pointer'
              }}
            >
              <input
                type="checkbox"
                checked={editMaintenance}
                onChange={(e) => setEditMaintenance(e.target.checked)}
                style={{ marginTop: '3px' }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#9a3412' }}>
                  Set Room Under Maintenance
                </div>
                <div style={{ fontSize: '0.78rem', color: '#c2410c', marginTop: '2px' }}>
                  When enabled, students will see an &quot;Under Maintenance&quot; badge and booking will be disabled.
                </div>
              </div>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {configRoom.isCustom ? 'Staff Registered Asset' : 'Core Library Asset'}
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setConfigRoom(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Changes
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
};