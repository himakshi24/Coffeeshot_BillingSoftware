import { useCallback, useEffect, useMemo, useState } from 'react';
import getRegisterId from '../utils/registerId';

const API_URL = process.env.NODE_ENV === 'development'
  ? '/api'
  : 'https://coffee-shot-production.up.railway.app/api';
const TABLE_LAYOUT_KEY = 'coffeeshot-pos-table-merges';
const TABLE_AVAILABILITY_KEY = 'coffeeshot-pos-table-availability';
const MAX_GUESTS_PER_TABLE = 4;
const tableNumbers = Array.from({ length: 20 }, (_, index) => index + 1);
const statusLabels = {
  available: 'Available',
  cooking: 'Cooking',
  ready: 'Ready to serve',
  'picked-up': 'Picked-up',
  unknown: 'Status unavailable',
};

const getTableNumbers = (tableNumber) => (
  [...new Set((String(tableNumber || '').match(/\d+/g) || [])
    .map(Number)
    .filter((number) => tableNumbers.includes(number)))]
);

const getOrderTableStatus = (status) => {
  if (status === 'ready') return 'ready';
  if (['placed', 'preparing'].includes(status)) return 'cooking';
  if (status === 'completed') return 'picked-up';
  return 'available';
};

const isReservationReleased = (order) => {
  if (!order.tableReservationReleasedAt) return false;
  const releasedAt = new Date(order.tableReservationReleasedAt).getTime();
  const assignedAt = new Date(order.tableReservationUpdatedAt || order.createdAt).getTime();
  return Number.isFinite(releasedAt) && releasedAt >= assignedAt;
};

function TablesPage({ onStartOrder, onNavigate }) {
  const [registerId, setRegisterId] = useState('');
  const [orders, setOrders] = useState([]);
  const [mergeGroups, setMergeGroups] = useState([]);
  const [availabilityOverrides, setAvailabilityOverrides] = useState({});
  const [selectedTableNumbers, setSelectedTableNumbers] = useState([]);
  const [selectedSyncTables, setSelectedSyncTables] = useState([]);
  const [selectedTableUnit, setSelectedTableUnit] = useState('');
  const [guestCount, setGuestCount] = useState('');
  const [isMergeMode, setIsMergeMode] = useState(false);
  const [isSyncDialogOpen, setIsSyncDialogOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOrders, setHasLoadedOrders] = useState(false);
  const [error, setError] = useState('');
  const [requiresSignIn, setRequiresSignIn] = useState(false);
  const maxGuestCount = selectedTableNumbers.length * MAX_GUESTS_PER_TABLE;

  const loadOrders = useCallback(async () => {
    if (!registerId) return;
    setLoading(true);
    setHasLoadedOrders(false);
    setError('');
    setRequiresSignIn(false);
    try {
      const token = window.localStorage.getItem('token');
      if (!token) {
        setRequiresSignIn(true);
        throw new Error('Sign in as an administrator to check store-wide table reservations.');
      }

      const response = await fetch(`${API_URL}/orders`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setRequiresSignIn(response.status === 401 || response.status === 403);
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.data)) {
        throw new Error(result.message || 'Could not sync table statuses.');
      }

      const allOrders = result.data;

      setOrders(allOrders);
      const nextOverrides = { ...availabilityOverrides };
      Object.entries(availabilityOverrides).forEach(([tableNumber, releasedAt]) => {
        const hasNewerOrder = allOrders.some((order) => (
          getTableNumbers(order.tableNumber).includes(Number(tableNumber))
          && new Date(order.tableReservationUpdatedAt || order.createdAt).getTime()
            > new Date(releasedAt).getTime()
        ));
        if (hasNewerOrder) delete nextOverrides[tableNumber];
      });
      if (Object.keys(nextOverrides).length !== Object.keys(availabilityOverrides).length) {
        window.localStorage.setItem(TABLE_AVAILABILITY_KEY, JSON.stringify(nextOverrides));
        setAvailabilityOverrides(nextOverrides);
      }
      setHasLoadedOrders(true);
    } catch (loadError) {
      console.error('Could not sync POS tables:', loadError);
      setError(loadError.message || 'Could not sync table statuses.');
    } finally {
      setLoading(false);
    }
  }, [availabilityOverrides, registerId]);

  useEffect(() => {
    try {
      const currentRegisterId = getRegisterId();
      const savedLayout = window.localStorage.getItem(TABLE_LAYOUT_KEY);
      if (savedLayout) {
        const parsedLayout = JSON.parse(savedLayout);
        const flattenedTables = Array.isArray(parsedLayout) ? parsedLayout.flat() : [];
        if (
          !Array.isArray(parsedLayout)
          || parsedLayout.some((group) => (
            !Array.isArray(group)
            || group.length < 2
            || group.some((number) => !tableNumbers.includes(number))
          ))
          || new Set(flattenedTables).size !== flattenedTables.length
        ) {
          throw new Error('The saved table layout is invalid.');
        }
        setMergeGroups(parsedLayout);
      }
      const savedAvailability = window.localStorage.getItem(TABLE_AVAILABILITY_KEY);
      if (savedAvailability) {
        const parsedAvailability = JSON.parse(savedAvailability);
        if (
          !parsedAvailability
          || typeof parsedAvailability !== 'object'
          || Array.isArray(parsedAvailability)
          || Object.keys(parsedAvailability).some((number) => (
            !tableNumbers.includes(Number(number))
            || Number.isNaN(new Date(parsedAvailability[number]).getTime())
          ))
        ) {
          throw new Error('The saved table availability is invalid.');
        }
        setAvailabilityOverrides(parsedAvailability);
      }
      setRegisterId(currentRegisterId);
    } catch (layoutError) {
      console.error('Could not initialize the table layout:', layoutError);
      setError(layoutError.message || 'Could not initialize tables.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (registerId) loadOrders();
  }, [loadOrders, registerId]);

  const tableStatuses = useMemo(() => {
    if (!hasLoadedOrders) return new Map(tableNumbers.map((number) => [number, 'unknown']));
    const ordersByTable = new Map();
    orders.forEach((order) => {
      if (isReservationReleased(order)) return;
      getTableNumbers(order.tableNumber).forEach((tableNumber) => {
        const currentOrder = ordersByTable.get(tableNumber);
        if (
          !currentOrder
          || new Date(order.createdAt).getTime() > new Date(currentOrder.createdAt).getTime()
        ) {
          ordersByTable.set(tableNumber, order);
        }
      });
    });

    return new Map(tableNumbers.map((number) => {
      const order = ordersByTable.get(number);
      const hasAvailabilityOverride = Object.prototype.hasOwnProperty.call(
        availabilityOverrides,
        number
      );
      return [
        number,
        hasAvailabilityOverride
          ? 'available'
          : order ? getOrderTableStatus(order.status) : 'available',
      ];
    }));
  }, [availabilityOverrides, hasLoadedOrders, orders]);

  const tableUnits = useMemo(() => {
    const assigned = new Set();
    const units = mergeGroups.map((group) => {
      group.forEach((number) => assigned.add(number));
      return group.slice().sort((first, second) => first - second);
    });
    tableNumbers.forEach((number) => {
      if (!assigned.has(number)) units.push([number]);
    });
    return units.sort((first, second) => first[0] - second[0]);
  }, [mergeGroups]);

  const reservations = useMemo(
    () => orders.filter((order) => (
      getTableNumbers(order.tableNumber).length > 0
      && ['placed', 'preparing', 'ready'].includes(order.status)
      && !isReservationReleased(order)
    )),
    [orders]
  );

  const persistMergeGroups = (groups) => {
    try {
      window.localStorage.setItem(TABLE_LAYOUT_KEY, JSON.stringify(groups));
      setMergeGroups(groups);
      setError('');
      return true;
    } catch (storageError) {
      console.error('Could not save the table layout:', storageError);
      setError('Could not save the table layout. Check browser storage permissions.');
      return false;
    }
  };

  const openSyncDialog = () => {
    setSelectedSyncTables([]);
    setIsSyncDialogOpen(true);
  };

  const syncTables = async (numbers) => {
    const tablesToSync = [...new Set(numbers.flatMap((number) => (
      mergeGroups.find((group) => group.includes(number)) || [number]
    )))];
    try {
      const token = window.localStorage.getItem('token');
      if (!token) throw new Error('Sign in as an administrator to sync table availability.');
      const response = await fetch(`${API_URL}/orders/tables/release`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tableNumbers: tablesToSync }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Could not sync table availability.');
      }

      const releasedAt = result.data?.releasedAt || new Date().toISOString();
      const nextOverrides = { ...availabilityOverrides };
      tablesToSync.forEach((number) => {
        nextOverrides[number] = releasedAt;
      });
      window.localStorage.setItem(TABLE_AVAILABILITY_KEY, JSON.stringify(nextOverrides));
      setAvailabilityOverrides(nextOverrides);
      setOrders((currentOrders) => currentOrders.map((order) => (
        ['placed', 'preparing', 'ready', 'completed'].includes(order.status)
        && getTableNumbers(order.tableNumber).some((number) => tablesToSync.includes(number))
          ? { ...order, tableReservationReleasedAt: releasedAt }
          : order
      )));
      setIsSyncDialogOpen(false);
      setSelectedSyncTables([]);
      setError('');
    } catch (syncError) {
      console.error('Could not sync table availability:', syncError);
      setError(syncError.message || 'Could not sync table availability.');
    }
  };

  const toggleSyncTable = (tableNumber) => {
    setSelectedSyncTables((currentSelection) => (
      currentSelection.includes(tableNumber)
        ? currentSelection.filter((number) => number !== tableNumber)
        : [...currentSelection, tableNumber].sort((first, second) => first - second)
    ));
  };

  const toggleMergeMode = () => {
    setSelectedTableNumbers([]);
    setIsMergeMode((currentMode) => !currentMode);
  };

  const toggleTableUnit = (unit, checked) => {
    setSelectedTableNumbers((currentSelection) => {
      const updatedSelection = checked
        ? [...new Set([...currentSelection, ...unit])]
        : currentSelection.filter((number) => !unit.includes(number));
      return updatedSelection.sort((first, second) => first - second);
    });
  };

  const saveMerging = () => {
    if (selectedTableNumbers.length < 2) return;
    const selected = new Set(selectedTableNumbers);
    const remainingGroups = mergeGroups.filter(
      (group) => !group.some((number) => selected.has(number))
    );
    if (persistMergeGroups([...remainingGroups, selectedTableNumbers])) {
      setSelectedTableNumbers([]);
      setIsMergeMode(false);
    }
  };

  const resetLayout = () => {
    if (persistMergeGroups([])) {
      setSelectedTableNumbers([]);
      setIsMergeMode(false);
    }
  };

  const getUnitStatus = (unit) => {
    const statuses = unit.map((number) => tableStatuses.get(number));
    if (statuses.includes('unknown')) return 'unknown';
    if (statuses.includes('cooking')) return 'cooking';
    if (statuses.includes('ready')) return 'ready';
    if (statuses.includes('picked-up')) return 'picked-up';
    return 'available';
  };

  const openTableOrder = (unit) => {
    if (getUnitStatus(unit) !== 'available') return;
    setSelectedTableUnit(unit.join('-'));
    setSelectedTableNumbers(unit);
    setGuestCount('');
    setError('');
  };

  const startTableOrder = (event) => {
    event.preventDefault();
    const parsedGuestCount = Number(guestCount);
    if (!Number.isInteger(parsedGuestCount) || parsedGuestCount < 1 || parsedGuestCount > maxGuestCount) {
      setError(`Enter between 1 and ${maxGuestCount} guests for the selected table${selectedTableNumbers.length === 1 ? '' : 's'}.`);
      return;
    }
    onStartOrder(selectedTableNumbers.join(', '), parsedGuestCount);
  };

  return (
    selectedTableNumbers.length > 0 && !isMergeMode ? (
      <section className="place-order-panel" aria-labelledby="guest-count-heading">
        <header className="place-order-heading">
          <div>
            <p className="eyebrow">TABLE ORDER</p>
            <h1 id="guest-count-heading">Enter number of guests</h1>
          </div>
          <button
            className="cart-close-button"
            type="button"
            aria-label="Go back to tables"
            onClick={() => setSelectedTableNumbers([])}
          >
            ×
          </button>
        </header>
        {error && <p className="cart-page-error" role="alert">{error}</p>}
        <form className="place-order-form" onSubmit={startTableOrder}>
          <label>
            <span>Table number</span>
            <input
              type="text"
              value={`Table ${selectedTableNumbers.join(', ')}`}
              readOnly
            />
          </label>
          <label>
            <span>Enter number of guests</span>
            <input
              type="number"
              min="1"
              max={maxGuestCount}
              step="1"
              value={guestCount}
              onChange={(event) => setGuestCount(event.target.value)}
              placeholder="Enter number of guests"
              required
              autoFocus
              aria-describedby="table-guest-limit"
            />
          </label>
          <p id="table-guest-limit" className="table-guest-limit">
            Maximum {maxGuestCount} {maxGuestCount === 1 ? 'guest' : 'guests'} for the selected table{selectedTableNumbers.length === 1 ? '' : 's'}.
          </p>
          <button className="place-order-submit" type="submit">
            Start Order
          </button>
        </form>
      </section>
    ) : (
    <section className="tables-page">
      <header className="tables-page-heading">
        <div>
          <p className="eyebrow">POINT OF SALE</p>
          <h1>Tables</h1>
        </div>
        <div className="tables-page-actions">
          <button type="button" onClick={toggleMergeMode}>
            {isMergeMode ? 'Cancel merging' : 'Merge Tables'}
          </button>
          {isMergeMode && (
            <button
              className="is-primary"
              type="button"
              onClick={saveMerging}
              disabled={selectedTableNumbers.length < 2}
            >
              Save Merging
            </button>
          )}
          <button type="button" onClick={openSyncDialog}>
            Sync Tables
          </button>
          <button type="button" onClick={loadOrders} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh Status'}
          </button>
          <button type="button" onClick={resetLayout}>Default Layout</button>
        </div>
      </header>

      {error && <p className="tables-error" role="alert">{error}</p>}
      {requiresSignIn && (
        <button className="orders-refresh-button" type="button" onClick={() => onNavigate('signin')}>
          Sign in as admin
        </button>
      )}

      <section className="tables-layout-section" aria-labelledby="table-layout-heading">
        <div className="tables-section-heading">
          <div>
            <h2 id="table-layout-heading">Table Layout</h2>
            <p>{isMergeMode ? 'Select two or more available tables to merge.' : 'Merged tables are displayed together.'}</p>
          </div>
          <div className="table-status-legend" aria-label="Table status legend">
            {Object.entries(statusLabels)
              .filter(([status]) => status !== 'unknown')
              .map(([status, label]) => (
              <span key={status}>
                <i className={`table-status-dot is-${status}`} aria-hidden="true" />
                {label}
              </span>
              ))}
            {!hasLoadedOrders && (
              <span>
                <i className="table-status-dot is-unknown" aria-hidden="true" />
                {statusLabels.unknown}
              </span>
            )}
          </div>
        </div>

        <div className="tables-grid">
          {tableUnits.map((unit) => {
            const status = getUnitStatus(unit);
            const unitKey = unit.join('-');
            const selected = isMergeMode
              ? unit.every((number) => selectedTableNumbers.includes(number))
              : selectedTableUnit === unitKey;
            const mergeDisabled = status !== 'available';
            const unitLabel = unit.length > 1
              ? `Tables ${unit.join(' + ')}`
              : `Table ${unit[0]}`;

            return (
              <label
                className={`table-tile is-${status}${selected ? ' is-selected' : ''}${status !== 'available' ? ' is-unavailable' : ''}`}
                key={unitKey}
              >
                {isMergeMode ? (
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={mergeDisabled}
                    onChange={(event) => toggleTableUnit(unit, event.target.checked)}
                    aria-label={`Select ${unitLabel} for merging`}
                  />
                ) : (
                  <input
                    type="radio"
                    name="selected-table"
                    checked={selected}
                    disabled={status !== 'available'}
                    onChange={() => openTableOrder(unit)}
                    aria-label={`Select ${unitLabel}`}
                  />
                )}
                <span
                  className="table-tile-number"
                  onClick={() => {
                    if (!isMergeMode && status === 'available') openTableOrder(unit);
                  }}
                >
                  {unitLabel}
                </span>
                <span className="table-tile-status">{statusLabels[status]}</span>
                <span className="table-tile-capacity">
                  Max {unit.length * MAX_GUESTS_PER_TABLE} guests
                </span>
              </label>
            );
          })}
        </div>
        {isMergeMode && (
          <p className="table-merge-hint">Only available tables can be merged.</p>
        )}
      </section>
      {isSyncDialogOpen && (
        <div className="order-modal-layer">
          <button
            className="order-modal-backdrop"
            type="button"
            aria-label="Close table sync dialog"
            onClick={() => setIsSyncDialogOpen(false)}
          />
          <section className="order-modal table-sync-dialog" role="dialog" aria-modal="true">
            <header className="order-modal-heading">
              <h2>Sync Tables</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setIsSyncDialogOpen(false)}
              >
                ×
              </button>
            </header>
            <p>Select the table(s) to make available for a new order.</p>
            <div className="table-sync-selection">
              {tableNumbers.map((number) => (
                <label key={number}>
                  <input
                    type="checkbox"
                    checked={selectedSyncTables.includes(number)}
                    onChange={() => toggleSyncTable(number)}
                  />
                  Table {number}
                </label>
              ))}
            </div>
            <p className="table-sync-note">
              This changes availability on this browser only. Existing orders are not changed.
            </p>
            <div className="table-sync-actions">
              <button
                type="button"
                onClick={() => syncTables(selectedSyncTables)}
                disabled={selectedSyncTables.length === 0}
              >
                Sync It
              </button>
              <button className="is-primary" type="button" onClick={() => syncTables(tableNumbers)}>
                Sync All Tables
              </button>
            </div>
          </section>
        </div>
      )}
      <section className="reservations-section" aria-labelledby="reservations-heading">
        <div className="tables-section-heading">
          <div>
            <h2 id="reservations-heading">Reservations</h2>
            <p>Active orders assigned to a table.</p>
          </div>
        </div>
        {loading ? (
          <p className="reservations-empty" role="status">Loading reservations...</p>
        ) : reservations.length > 0 ? (
          <div className="reservations-list">
            {reservations.map((order) => (
              <article className="reservation-card" key={order._id}>
                <div>
                  <strong>{order.customerName || 'Guest'}</strong>
                  <span>{order.tableNumber ? `Table ${order.tableNumber}` : ''}</span>
                  {order.guestCount && (
                    <span>{order.guestCount} {order.guestCount === 1 ? 'guest' : 'guests'}</span>
                  )}
                </div>
                <p>{new Date(order.createdAt).toLocaleString()}</p>
                <span className={`reservation-status is-${getOrderTableStatus(order.status)}`}>
                  {statusLabels[getOrderTableStatus(order.status)]}
                </span>
              </article>
            ))}
          </div>
        ) : !error ? (
          <p className="reservations-empty">No active table reservations.</p>
        ) : null}
      </section>
    </section>
    )
  );
}

export default TablesPage;
