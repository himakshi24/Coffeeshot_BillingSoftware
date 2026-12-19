import { useCallback, useEffect, useRef, useState } from 'react';

const HELPER_URL = 'http://127.0.0.1:4318';

function SettingsPage() {
  const [tab, setTab] = useState('printers');
  const [helperStatus, setHelperStatus] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState(
    () => window.localStorage.getItem('coffeeshot-printer') || '',
  );
  const [devices, setDevices] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const helperWasAvailable = useRef(false);

  const helperRequest = useCallback(async (path, options = {}) => {
    const response = await fetch(`${HELPER_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'The local helper request failed.');
    }
    return result;
  }, []);

  const refreshPrinters = useCallback(async () => {
    try {
      const printerResult = await helperRequest('/api/printers');
      setPrinters(printerResult.data);
      setError('');
    } catch (helperError) {
      setPrinters([]);
      setError(helperError.message);
    }
  }, [helperRequest]);

  const refreshStatus = useCallback(async () => {
    try {
      const statusResult = await helperRequest('/api/status');
      const justConnected = !helperWasAvailable.current;
      helperWasAvailable.current = true;
      setHelperStatus(statusResult.data);
      setError('');
      if (justConnected) await refreshPrinters();
      return true;
    } catch (helperError) {
      helperWasAvailable.current = false;
      setHelperStatus(null);
      setPrinters([]);
      setError(`${helperError.message} Start the CoffeeShot local helper on this device.`);
      return false;
    }
  }, [helperRequest, refreshPrinters]);

  const refreshHelper = useCallback(async () => {
    if (await refreshStatus()) await refreshPrinters();
  }, [refreshPrinters, refreshStatus]);

  useEffect(() => {
    refreshHelper();
    const interval = window.setInterval(refreshStatus, 10000);
    return () => window.clearInterval(interval);
  }, [refreshHelper, refreshStatus]);

  const savePrinter = () => {
    if (!selectedPrinter) {
      setError('Choose a printer before saving.');
      return;
    }
    window.localStorage.setItem('coffeeshot-printer', selectedPrinter);
    setError('');
    setNotice('Printer preference saved on this device.');
  };

  const changeLocalServer = async (action) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await helperRequest(`/api/server/${action}`, { method: 'POST' });
      if (!(await refreshStatus())) {
        throw new Error('The local server action completed, but helper status could not be refreshed.');
      }
      setNotice(action === 'start' ? 'Local POS server started.' : 'Local POS server stopped.');
    } catch (serverError) {
      console.error(`Could not ${action} local server:`, serverError);
      setError(serverError.message);
    } finally {
      setBusy(false);
    }
  };

  const scanDevices = async () => {
    setError('');
    setNotice('');
    if (!navigator.hid?.requestDevice) {
      setError('This browser does not support WebHID. Use a compatible Chromium browser on this device.');
      return;
    }
    try {
      const found = await navigator.hid.requestDevice({ filters: [] });
      const known = await navigator.hid.getDevices();
      const combined = [...new Map([...known, ...found].map((device) => [
        `${device.vendorId}-${device.productId}-${device.productName}`,
        {
          name: device.productName || 'USB/HID device',
          vendorId: device.vendorId,
          productId: device.productId,
        },
      ])).values()];
      setDevices(combined);
      setNotice(combined.length ? 'Locally connected USB/HID devices listed.' : 'No USB/HID devices were selected.');
    } catch (scanError) {
      if (scanError.name === 'NotFoundError') {
        setNotice('No USB/HID device was selected.');
      } else {
        console.error('Could not scan local USB/HID devices:', scanError);
        setError(scanError.message || 'Could not scan local devices.');
      }
    }
  };

  return (
    <section className="management-page">
      <header className="management-heading">
        <div>
          <p className="eyebrow">POINT OF SALE</p>
          <h1>Settings</h1>
          <p>Configure a local printer and manage the optional local POS server.</p>
        </div>
      </header>

      <nav className="report-tabs" aria-label="Settings sections">
        <button type="button" className={tab === 'printers' ? 'is-active' : ''} onClick={() => setTab('printers')}>Printers</button>
        <button type="button" className={tab === 'local' ? 'is-active' : ''} onClick={() => setTab('local')}>Local server</button>
      </nav>
      {error && <p className="management-message is-error" role="alert">{error}</p>}
      {notice && <p className="management-message is-success" role="status">{notice}</p>}

      {tab === 'printers' ? (
        <section className="management-card settings-card">
          <div className="management-section-heading">
            <div><h2>Add printer</h2><p>Printer discovery is performed by the local helper on this computer.</p></div>
            <button type="button" className="management-secondary" onClick={refreshHelper}>Refresh printers</button>
          </div>
          {printers.length === 0 ? (
            <p className="management-empty">No printers returned. Make sure a printer is installed in Windows and the local helper is running.</p>
          ) : (
            <label className="settings-select">
              Printer
              <select value={selectedPrinter} onChange={(event) => setSelectedPrinter(event.target.value)}>
                <option value="">Select a printer</option>
                {printers.map((printer) => (
                  <option key={printer.name} value={printer.name}>{printer.name}{printer.isDefault ? ' (default)' : ''}</option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="management-primary" onClick={savePrinter} disabled={!printers.length}>Save printer</button>
          {selectedPrinter && <p className="settings-current-printer">Saved printer preference: <strong>{selectedPrinter}</strong></p>}
          <p className="settings-note">This saves the printer preference. Printing still uses the browser print dialog until a printer driver workflow is configured.</p>
        </section>
      ) : (
        <div className="management-grid">
          <section className="management-card settings-card">
            <div className="management-section-heading">
              <div><h2>Local server</h2><p>Share the POS on the local network when the helper is installed.</p></div>
              <span className={`service-status${helperStatus ? ' is-online' : ''}`}><i />{helperStatus ? 'Helper connected' : 'Helper offline'}</span>
            </div>
            <dl className="local-server-details">
              <div><dt>Device IP address</dt><dd>{helperStatus?.localAddresses?.length ? helperStatus.localAddresses.join(', ') : 'Unavailable'}</dd></div>
              <div><dt>Local POS server</dt><dd>{helperStatus?.serverRunning ? `Running on port ${helperStatus.serverPort}` : 'Stopped'}</dd></div>
            </dl>
            <div className="management-button-row">
              <button type="button" className="management-secondary" disabled={!helperStatus || busy || helperStatus.serverRunning} onClick={() => changeLocalServer('start')}>
                {busy ? 'Working...' : 'Start server'}
              </button>
              <button type="button" className="management-secondary is-danger-button" disabled={!helperStatus || busy || !helperStatus.serverRunning} onClick={() => changeLocalServer('stop')}>
                Stop server
              </button>
              <button type="button" className="management-secondary" onClick={refreshHelper}>Refresh status</button>
            </div>
            <p className="settings-note">Install and run <code>local-agent/server.js</code> on this computer. The helper is required for real printer discovery and local server controls.</p>
          </section>

          <section className="management-card settings-card">
            <div className="management-section-heading">
              <div><h2>Connected devices</h2><p>Ask the browser to list locally connected USB/HID devices.</p></div>
              <button type="button" className="management-secondary" onClick={scanDevices}>Scan devices</button>
            </div>
            {devices.length === 0 ? <p className="management-empty">No USB/HID devices listed. Select supported devices in the browser permission prompt.</p> : (
              <ul className="device-list">{devices.map((device) => (
                <li key={`${device.vendorId}-${device.productId}-${device.name}`}>
                  <span>{device.name}</span><small>Vendor {device.vendorId} · Product {device.productId}</small>
                </li>
              ))}</ul>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

export default SettingsPage;
