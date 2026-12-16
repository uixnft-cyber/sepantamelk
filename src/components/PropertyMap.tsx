import { useEffect } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin } from 'lucide-react';
import { toPersianDigits } from '../utils/format';
import { buildGoogleMapsExternalUrl, isValidCoordinatePair } from '../utils/maps';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

interface MapCenterSyncProps {
  lat?: number;
  lng?: number;
}

function MapCenterSync({ lat, lng }: MapCenterSyncProps) {
  const map = useMap();
  useEffect(() => {
    if (!map || !isValidCoordinatePair(lat, lng)) return;
    map.panTo({ lat: lat!, lng: lng! });
  }, [map, lat, lng]);
  return null;
}

interface PropertyMapProps {
  mode: 'view' | 'picker';
  latitude?: number;
  longitude?: number;
  mapUrl?: string;
  title?: string;
  addressText?: string;
  onSelectCoords?: (lat: number, lng: number) => void;
}

export function PropertyMap({
  mode,
  latitude,
  longitude,
  mapUrl,
  title,
  addressText,
  onSelectCoords,
}: PropertyMapProps) {
  const hasCoords = isValidCoordinatePair(latitude, longitude);
  const externalUrl = buildGoogleMapsExternalUrl(latitude, longitude, mapUrl);

  const centerCoords = hasCoords
    ? { lat: latitude!, lng: longitude! }
    : { lat: 35.7219, lng: 51.3347 };

  if (mode === 'view' && !hasCoords && !externalUrl) {
    return null;
  }

  return (
    <div className="space-y-3">
      {hasCoords || mode === 'picker' ? (
        MAPS_API_KEY ? (
          <div
            className={`w-full rounded-xl overflow-hidden border border-slate-200 bg-[#F5F6F6] ${
              mode === 'picker' ? 'h-[260px]' : 'h-[340px]'
            }`}
          >
            <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} language="fa">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={centerCoords}
                defaultZoom={hasCoords ? 15 : 11}
                gestureHandling={mode === 'picker' ? 'greedy' : 'cooperative'}
                onClick={(ev) => {
                  if (mode !== 'picker' || !onSelectCoords) return;
                  const clicked = ev.detail?.latLng;
                  if (clicked && isValidCoordinatePair(clicked.lat, clicked.lng)) {
                    onSelectCoords(
                      Number(clicked.lat.toFixed(6)),
                      Number(clicked.lng.toFixed(6)),
                    );
                  }
                }}
                style={{ width: '100%', height: '100%' }}
              >
                <MapCenterSync lat={latitude} lng={longitude} />
                {hasCoords && (
                  <AdvancedMarker
                    position={{ lat: latitude!, lng: longitude! }}
                    title={title || 'موقعیت ملک'}
                  >
                    <Pin
                      background="#009F9B"
                      borderColor="#007E7A"
                      glyphColor="#D9A441"
                      scale={1.15}
                    />
                  </AdvancedMarker>
                )}
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5 text-xs text-[#454545]/80 space-y-2">
            <p className="font-semibold text-[#454545]">نمایش موقعیت مکانی ثبت‌شده</p>
            {hasCoords && (
              <p className="font-mono tabular-nums" dir="ltr">
                {latitude?.toFixed(6)}, {longitude?.toFixed(6)}
              </p>
            )}
          </div>
        )
      ) : (
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2.5 text-sm text-[#454545]">
            <MapPin className="w-5 h-5 text-[#D9A441] shrink-0" />
            <span>
              موقعیت دقیق این ملک از طریق لینک گوگل مپ ثبت‌شده توسط مشاور قابل مشاهده است.
            </span>
          </div>
        </div>
      )}

      {/* Coordinates & External Google Maps Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#454545]/80">
        <div className="flex items-center gap-2 flex-wrap">
          <MapPin className="w-4 h-4 text-[#D9A441] shrink-0" />
          {addressText && <span>{addressText}</span>}
          {hasCoords && (
            <span className="font-mono tabular-nums text-[#454545]/65" dir="ltr">
              ({toPersianDigits(latitude!.toFixed(5))}, {toPersianDigits(longitude!.toFixed(5))})
            </span>
          )}
        </div>

        {externalUrl && (
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            مشاهده و مسیریابی در گوگل مپ
          </a>
        )}
      </div>
    </div>
  );
}
