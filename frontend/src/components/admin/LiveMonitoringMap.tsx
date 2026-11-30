import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapMarkerComplaint {
  id: number;
  complaint_number: string;
  title: string;
  category: string;
  village_name: string;
  location: string;
  department_name: string;
  status: string;
  priority: string;
  is_overdue: boolean;
  lat: number;
  lng: number;
  created_at?: string;
}

interface Props {
  markers: MapMarkerComplaint[];
  onSelectComplaint?: (marker: MapMarkerComplaint) => void;
}

const getMarkerColor = (m: MapMarkerComplaint) => {
  if (m.is_overdue || m.status === 'REJECTED' || m.status === 'ESCALATED') return '#F43F5E';
  if (m.status === 'RESOLVED' || m.status === 'CLOSED') return '#12B886';
  if (m.status === 'IN_PROGRESS' || m.status === 'UNDER_REVIEW') return '#22B8CF';
  if (m.status === 'AWAITING_CITIZEN_RESPONSE' || m.status === 'APPEALED') return '#6C5CE7';
  return '#F59E0B';
};

const escapeHtml = (value: string) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const LiveMonitoringMap: React.FC<Props> = ({ markers, onSelectComplaint }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.1738, 88.2445],
      zoom: 14,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (markers.length === 0) {
      map.setView([22.1738, 88.2445], 14);
      return;
    }

    const bounds: Array<[number, number]> = [];

    markers.forEach((m) => {
      const color = getMarkerColor(m);
      bounds.push([m.lat, m.lng]);

      const circle = L.circleMarker([m.lat, m.lng], {
        radius: 9,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const popupHtml = `
        <div style="min-width:220px;font-family:Inter,sans-serif;color:#0F172A;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
            <strong style="font-family:monospace;font-size:12px;color:#4338CA;">${escapeHtml(m.complaint_number)}</strong>
            <span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:999px;background:${color}22;color:${color};">${escapeHtml(m.is_overdue ? 'OVERDUE' : m.status.replace(/_/g, ' '))}</span>
          </div>
          <div style="font-size:13px;font-weight:700;margin-bottom:4px;">${escapeHtml(m.title)}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:2px;">Village / Ward: <strong>${escapeHtml(m.location)}</strong></div>
          <div style="font-size:11px;color:#475569;margin-bottom:2px;">Category: ${escapeHtml(m.category)}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:8px;">Dept: ${escapeHtml(m.department_name)}</div>
          <a href="/admin/complaints/${m.id}" style="display:inline-block;padding:5px 10px;border-radius:8px;background:#4338CA;color:#fff;font-size:11px;font-weight:700;text-decoration:none;">Inspect Complete Details &rarr;</a>
        </div>
      `;

      circle.bindPopup(popupHtml);
      circle.on('click', () => {
        onSelectComplaint?.(m);
      });
      circle.addTo(group);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 15);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    }
  }, [markers, onSelectComplaint]);

  return (
    <div className="relative w-full h-[380px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700/80 z-0">
      <div ref={containerRef} className="w-full h-full" />
      {markers.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/15 backdrop-blur-[1px]">
          <div className="rounded-xl bg-white/95 dark:bg-[#171B3A]/95 px-4 py-3 text-center shadow-lg border border-slate-200 dark:border-slate-700 max-w-xs">
            <p className="text-xs font-bold text-slate-900 dark:text-white">No Geotagged Complaints Match Filter</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-300 mt-0.5">
              Markers appear here automatically when complaints include ward/village coordinates.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default LiveMonitoringMap;
