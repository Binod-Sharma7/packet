
import { useEffect, useRef, useState } from "react";
import { onValue, ref, set } from "firebase/database";
import { database } from "./firebase";

// NAVIGATION
const navigation = [
  { id: "overview", icon: "◫", label: "Overview" },
  { id: "devices", icon: "▣", label: "IoT Devices" },
  { id: "traffic", icon: "⌁", label: "Network Traffic" },
  { id: "events", icon: "⚠", label: "Security Events" },
  { id: "risk", icon: "⬡", label: "Risk Assessment" },
  { id: "control", icon: "◉", label: "Device Control" },
];

// SAMPLE EVENTS
const sampleEvents = [
  {
    id: 1,
    title: "Device Connected",
    detail: "ESP32 Smart Bulb connected to network",
    severity: "Low",
    time: "Sample event",
    icon: "↗",
  },
  {
    id: 2,
    title: "Device Status Updated",
    detail: "Smart Bulb status synchronized",
    severity: "Info",
    time: "Sample event",
    icon: "◉",
  },
  {
    id: 3,
    title: "Traffic Monitoring",
    detail: "Network monitoring awaiting backend",
    severity: "Info",
    time: "Sample event",
    icon: "⌁",
  },
];

// ILLUSTRATIVE TRAFFIC DATA
const trafficData = [
  { time: "10:00", incoming: 12, outgoing: 7 },
  { time: "10:05", incoming: 18, outgoing: 11 },
  { time: "10:10", incoming: 14, outgoing: 9 },
  { time: "10:15", incoming: 26, outgoing: 16 },
  { time: "10:20", incoming: 21, outgoing: 13 },
  { time: "10:25", incoming: 32, outgoing: 20 },
  { time: "10:30", incoming: 25, outgoing: 15 },
  { time: "10:35", incoming: 38, outgoing: 24 },
  { time: "10:40", incoming: 30, outgoing: 18 },
  { time: "10:45", incoming: 43, outgoing: 28 },
];

// TRAFFIC CHART
function TrafficChart() {
  const width = 700;
  const height = 220;
  const max = 50;

  const makePoints = (key) =>
    trafficData
      .map((item, index) => {
        const x = (index / (trafficData.length - 1)) * width;
        const y = height - (item[key] / max) * height;
        return `${x},${y}`;
      })
      .join(" ");

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="traffic-chart"
        preserveAspectRatio="none"
        role="img"
        aria-label="Illustrative network traffic chart"
      >
        {[0, 1, 2, 3, 4].map((line) => (
          <line
            key={line}
            x1="0"
            x2={width}
            y1={line * (height / 4)}
            y2={line * (height / 4)}
            className="chart-grid"
          />
        ))}

        <polyline
          points={makePoints("incoming")}
          className="chart-line incoming-line"
        />

        <polyline
          points={makePoints("outgoing")}
          className="chart-line outgoing-line"
        />
      </svg>

      <div className="chart-labels">
        {trafficData
          .filter((_, index) => index % 2 === 0)
          .map((item) => (
            <span key={item.time}>{item.time}</span>
          ))}
      </div>
    </div>
  );
}

// STAT CARD
function StatCard({ icon, label, value, note, color }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${color}`}>{icon}</div>

      <div className="stat-info">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
    </div>
  );
}

// EVENT TABLE
function EventTable({ events }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Event</th>
            <th>Details</th>
            <th>Severity</th>
            <th>Time</th>
          </tr>
        </thead>

        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td>
                <span className="event-name">
                  <span className="event-icon">
                    {event.icon}
                  </span>
                  {event.title}
                </span>
              </td>

              <td>{event.detail}</td>

              <td>
                <span
                  className={`severity ${event.severity.toLowerCase()}`}
                >
                  {event.severity}
                </span>
              </td>

              <td>{event.time}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// MAIN APP
function App() {
  const [currentState, setCurrentState] = useState(null);

  const [connection, setConnection] = useState({
    kind: "connecting",
    text: "Connecting...",
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activePage, setActivePage] = useState("overview");

  const updateInProgress = useRef(false);

  // FIREBASE REALTIME CONNECTION
  useEffect(() => {
    const stateRef = ref(database, "device/state");
    const connectedRef = ref(database, ".info/connected");

    const unsubscribeConnection = onValue(
      connectedRef,
      (snapshot) => {
        if (snapshot.val() === true) {
          setConnection({
            kind: "connected",
            text: "Firebase Connected",
          });
        } else {
          setConnection({
            kind: "connecting",
            text: "Connecting...",
          });
        }
      },
      (firebaseError) => {
        setConnection({
          kind: "error",
          text: "Connection Error",
        });

        setError(firebaseError.message);
        setLoading(false);
      }
    );

    const unsubscribeState = onValue(
      stateRef,
      (snapshot) => {
        const value = snapshot.val();

        setCurrentState(
          typeof value === "boolean" ? value : null
        );

        setLoading(false);
        updateInProgress.current = false;

        if (typeof value !== "boolean") {
          setError(
            "The value at /device/state must be a boolean."
          );
        } else {
          setError("");
        }
      },
      (firebaseError) => {
        setConnection({
          kind: "error",
          text: "Firebase Error",
        });

        setError(firebaseError.message);
        setLoading(false);
        updateInProgress.current = false;
      }
    );

    return () => {
      unsubscribeConnection();
      unsubscribeState();
    };
  }, []);

  // UPDATE BULB STATE
  async function updateDeviceState(nextState) {
    if (
      updateInProgress.current ||
      currentState === nextState ||
      connection.kind !== "connected"
    ) {
      return;
    }

    updateInProgress.current = true;
    setLoading(true);
    setError("");

    try {
      await set(ref(database, "device/state"), nextState);
    } catch (firebaseError) {
      setConnection({
        kind: "error",
        text: "Update Failed",
      });

      setError(firebaseError.message);
      setLoading(false);
      updateInProgress.current = false;
    }
  }

  const statusText =
    currentState === null
      ? "Unknown"
      : currentState
        ? "ON"
        : "OFF";

  const pageTitle =
    navigation.find((item) => item.id === activePage)?.label ||
    "Overview";

  // OVERVIEW
  function renderOverview() {
    return (
      <>
        <div className="stats-grid">
          <StatCard
            icon="▣"
            label="Total Devices"
            value="01"
            note="Registered devices"
            color="blue"
          />

          <StatCard
            icon="◉"
            label="Online Devices"
            value={connection.kind === "connected" ? "01" : "00"}
            note="Firebase connectivity"
            color="green"
          />

          <StatCard
            icon="⚠"
            label="Security Events"
            value="03"
            note="Illustrative events"
            color="orange"
          />

          <StatCard
            icon="⬡"
            label="Average Risk"
            value="15/100"
            note="Illustrative score"
            color="purple"
          />
        </div>

        <div className="content-grid">
          <section className="panel traffic-panel">
            <div className="panel-heading">
              <div>
                <h2>Network Traffic</h2>
                <p>Illustrative monitoring data</p>
              </div>

              <span className="demo-badge">DEMO DATA</span>
            </div>

            <div className="traffic-summary">
              <div>
                <span className="legend-dot incoming-dot" />
                <small>Incoming</small>
                <strong>--</strong>
              </div>

              <div>
                <span className="legend-dot outgoing-dot" />
                <small>Outgoing</small>
                <strong>--</strong>
              </div>
            </div>

            <TrafficChart />

            <p className="chart-note">
              Live packet statistics will appear after backend integration.
            </p>
          </section>

          <section className="panel device-summary">
            <div className="panel-heading">
              <div>
                <h2>Device Overview</h2>
                <p>Registered IoT devices</p>
              </div>

              <span className="device-icon">▣</span>
            </div>

            <div className="device-mini-card">
              <div className="bulb-icon">💡</div>

              <div className="device-mini-info">
                <strong>Smart Bulb</strong>
                <span>ESP32 Device</span>
              </div>

              <span
                className={`status-pill ${
                  connection.kind === "connected"
                    ? "online"
                    : "offline"
                }`}
              >
                {connection.kind === "connected"
                  ? "Online"
                  : "Offline"}
              </span>
            </div>

            <div className="device-details">
              <div>
                <span>Device ID</span>
                <strong>esp32_001</strong>
              </div>

              <div>
                <span>GPIO</span>
                <strong>GPIO 25</strong>
              </div>

              <div>
                <span>Bulb Status</span>
                <strong className={currentState ? "green-text" : ""}>
                  {statusText}
                </strong>
              </div>

              <div>
                <span>Risk Score</span>
                <strong>15/100 (Demo)</strong>
              </div>
            </div>

            <button
              className="text-button"
              onClick={() => setActivePage("devices")}
            >
              View device details →
            </button>
          </section>
        </div>

        <section className="panel events-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent Security Events</h2>
              <p>Sample events awaiting backend integration</p>
            </div>

            <button
              className="text-button"
              onClick={() => setActivePage("events")}
            >
              View all →
            </button>
          </div>

          <EventTable events={sampleEvents.slice(0, 3)} />
        </section>
      </>
    );
  }

  // DEVICE MANAGEMENT
  function renderDevices() {
    return (
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>IoT Device Management</h2>
            <p>Manage and monitor connected devices</p>
          </div>

          <span className="demo-badge">1 REGISTERED</span>
        </div>

        <div className="device-card-full">
          <div className="device-card-top">
            <div className="device-large-icon">💡</div>

            <div className="device-card-title">
              <h3>Smart Bulb</h3>
              <p>ESP32 Development Board</p>

              <span
                className={`status-pill ${
                  connection.kind === "connected"
                    ? "online"
                    : "offline"
                }`}
              >
                {connection.kind === "connected"
                  ? "Online"
                  : "Offline"}
              </span>
            </div>
          </div>

          <div className="device-info-grid">
            <div>
              <span>Device ID</span>
              <strong>esp32_001</strong>
            </div>

            <div>
              <span>Device Type</span>
              <strong>ESP32</strong>
            </div>

            <div>
              <span>GPIO Pin</span>
              <strong>25</strong>
            </div>

            <div>
              <span>Database Path</span>
              <strong>/device/state</strong>
            </div>

            <div>
              <span>Connection</span>
              <strong>{connection.text}</strong>
            </div>

            <div>
              <span>Current State</span>
              <strong>{statusText}</strong>
            </div>
          </div>

          <div className="info-note">
            IP address and MAC address will be populated from
            ESP32 telemetry in a future backend integration.
          </div>
        </div>
      </section>
    );
  }

  // NETWORK TRAFFIC
  function renderTraffic() {
    return (
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Network Traffic Monitor</h2>
            <p>Network traffic visualization</p>
          </div>

          <span className="demo-badge">DEMO DATA</span>
        </div>

        <div className="traffic-big-stats">
          <div>
            <span>Incoming Traffic</span>
            <strong>Not connected</strong>
            <small>Waiting for monitoring backend</small>
          </div>

          <div>
            <span>Outgoing Traffic</span>
            <strong>Not connected</strong>
            <small>Waiting for monitoring backend</small>
          </div>
        </div>

        <TrafficChart />

        <div className="info-note">
          This chart uses illustrative sample values.
          Actual packet counts, bandwidth, protocols and traffic
          history will be connected through Python monitoring.
        </div>
      </section>
    );
  }

  // SECURITY EVENTS
  function renderEvents() {
    return (
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Security Event Logs</h2>
            <p>Event monitoring and history</p>
          </div>

          <span className="demo-badge">SAMPLE EVENTS</span>
        </div>

        <EventTable events={sampleEvents} />

        <div className="info-note">
          Real security events will be stored in Firebase or
          received from the monitoring backend.
        </div>
      </section>
    );
  }

  // RISK ASSESSMENT
  function renderRisk() {
    return (
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Risk Assessment</h2>
            <p>Rule-based risk scoring placeholder</p>
          </div>

          <span className="demo-badge">DEMO SCORE</span>
        </div>

        <div className="risk-card">
          <div className="risk-score">
            <strong>15</strong>
            <span>/100</span>
          </div>

          <div className="risk-progress">
            <div style={{ width: "15%" }} />
          </div>

          <span className="severity low">
            Low Risk (Illustrative)
          </span>

          <p>
            This is a placeholder score, not a result of an
            actual security assessment.
          </p>
        </div>

        <div className="device-info-grid">
          <div>
            <span>Device</span>
            <strong>Smart Bulb</strong>
          </div>

          <div>
            <span>Device ID</span>
            <strong>esp32_001</strong>
          </div>

          <div>
            <span>Assessment</span>
            <strong>Pending backend</strong>
          </div>

          <div>
            <span>ML Detection</span>
            <strong>Not integrated</strong>
          </div>
        </div>
      </section>
    );
  }

  // DEVICE CONTROL
  function renderControl() {
    return (
      <section className="panel control-panel">
        <div className="panel-heading">
          <div>
            <h2>Device Control</h2>
            <p>Control your ESP32 connected smart bulb</p>
          </div>

          <span className="demo-badge">FIREBASE LIVE</span>
        </div>

        <div className="bulb-control">
          <div
            className={`bulb-visual ${
              currentState ? "bulb-on" : ""
            }`}
          >
            💡
          </div>

          <h3>Smart Bulb</h3>
          <p>ESP32 · GPIO 25</p>

          <div
            className={`large-device-status ${
              currentState ? "active" : "inactive"
            }`}
          >
            {loading && currentState === null
              ? "Loading..."
              : statusText}
          </div>

          <div className="controls">
            <button
              className="control-button on"
              type="button"
              disabled={
                loading ||
                currentState === true ||
                connection.kind !== "connected"
              }
              onClick={() => updateDeviceState(true)}
            >
              Turn ON
            </button>

            <button
              className="control-button off"
              type="button"
              disabled={
                loading ||
                currentState === false ||
                connection.kind !== "connected"
              }
              onClick={() => updateDeviceState(false)}
            >
              Turn OFF
            </button>
          </div>

          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}

          <div className="connection-message">
            <span
              className={`connection-dot ${connection.kind}`}
            />
            {connection.text}
          </div>
        </div>
      </section>
    );
  }

  // PAGE ROUTING
  function renderPage() {
    switch (activePage) {
      case "devices":
        return renderDevices();

      case "traffic":
        return renderTraffic();

      case "events":
        return renderEvents();

      case "risk":
        return renderRisk();

      case "control":
        return renderControl();

      default:
        return renderOverview();
    }
  }

  // MAIN LAYOUT
  return (
    <main className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">N</div>

          <div>
            <strong>NETGUARD</strong>
            <span>IoT SECURITY</span>
          </div>
        </div>

        <div className="sidebar-label">MAIN MENU</div>

        <nav className="sidebar-nav">
          {navigation.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${
                activePage === item.id ? "active" : ""
              }`}
              onClick={() => setActivePage(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>

              {item.label}

              {item.id === "events" && (
                <span className="nav-count">3</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className={`connection-dot ${connection.kind}`} />

            <div>
              <strong>System Status</strong>
              <span>{connection.text}</span>
            </div>
          </div>

          <div className="sidebar-version">
            IoT Security Monitor v1.0
          </div>
        </div>
      </aside>

      <section className="main-content">
        <header className="topbar">
          <div>
            <div className="breadcrumb">
              Security Center <span>/</span> {pageTitle}
            </div>

            <h1>{pageTitle}</h1>
          </div>

          <div className="topbar-right">
            <div
              className={`connection-badge ${connection.kind}`}
            >
              <span className="dot" />
              {connection.text}
            </div>

            <div className="profile-avatar">BS</div>
          </div>
        </header>

        <div className="page-content">
          {renderPage()}
        </div>

        <footer className="footer">
          <span>NETGUARD · IoT Security Monitoring</span>
          <span>Frontend Preview v1.0</span>
        </footer>
      </section>
    </main>
  );
}

export default App;
