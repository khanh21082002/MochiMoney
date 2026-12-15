import React, { useEffect, useRef, useState } from 'react';
import { useMochiTheme } from '../../context/ThemeContext';
import styles from './MochiMascot.module.scss';

export type MochiMood =
  | 'happy'
  | 'waving'
  | 'thinking'
  | 'celebrating'
  | 'worried'
  | 'sleeping'
  | 'rich';

export type MochiSkin = 'classic' | 'matcha' | 'sakura' | 'tet' | 'noel' | 'astronaut';

interface MochiMascotProps {
  mood?: MochiMood;
  skin?: MochiSkin | string;
  size?: number;
  className?: string;
  animate?: boolean;
  interactive?: boolean;
}

const CHEER_LINES = [
  'Hihi nhột quá! 🍡',
  'Tiết kiệm giỏi lắm!',
  'Ví khỏe mỗi ngày nha!',
  'Mochi cổ vũ bạn! ✨',
  'Ghi chi tiêu liền tay!',
  'Yêu bạn nhiều! 💖',
];

export const MochiMascot: React.FC<MochiMascotProps> = ({
  mood = 'happy',
  skin: skinProp,
  size = 84,
  className = '',
  animate = true,
  interactive = true,
}) => {
  let contextSkin = 'classic';
  try {
    contextSkin = useMochiTheme().activeSkin;
  } catch {
    contextSkin = 'classic';
  }
  const skin = (skinProp || contextSkin || 'classic') as MochiSkin;

  const [poked, setPoked] = useState(false);
  const [cheer, setCheer] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handlePoke = (e: React.MouseEvent) => {
    if (!interactive) return;
    // Let parent click still work if small icon inside button/link; show bubble for larger mascots
    if (size >= 56) {
      e.stopPropagation();
      const line = CHEER_LINES[Math.floor(Math.random() * CHEER_LINES.length)];
      setCheer(line);
    }
    setPoked(false);
    window.requestAnimationFrame(() => setPoked(true));
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setPoked(false);
      setCheer(null);
    }, 1550);
  };

  const activeMood: MochiMood = poked ? 'celebrating' : mood;

  const bodyFill =
    skin === 'matcha'
      ? '#E5F7E6'
      : skin === 'sakura'
      ? '#FFEBF2'
      : skin === 'tet'
      ? '#FFF5EE'
      : skin === 'noel'
      ? '#F7FCFF'
      : skin === 'astronaut'
      ? '#F5F2FF'
      : activeMood === 'celebrating'
      ? '#FFF3F7'
      : activeMood === 'rich'
      ? '#F2FFF9'
      : '#FFFDFB';

  const strokeColor =
    skin === 'matcha'
      ? '#A5D6A7'
      : skin === 'sakura'
      ? '#F4B6CC'
      : skin === 'tet'
      ? '#F6B89E'
      : skin === 'astronaut'
      ? '#B9A7F0'
      : '#E8D2E1';

  const earAccent =
    skin === 'matcha'
      ? '#81C784'
      : skin === 'sakura'
      ? '#F48FB1'
      : skin === 'tet'
      ? '#EF5350'
      : skin === 'noel'
      ? '#66BB6A'
      : '#F7A8B8';

  const moodClass =
    activeMood === 'celebrating'
      ? styles.celebrating
      : activeMood === 'waving'
      ? styles.waving
      : activeMood === 'worried'
      ? styles.worried
      : activeMood === 'sleeping'
      ? styles.sleeping
      : '';

  return (
    <span
      className={`${styles.wrapper} ${animate ? styles.animated : ''} ${moodClass} ${
        interactive ? styles.interactive : ''
      } ${poked ? styles.poked : ''} ${className}`}
      style={{ width: size, height: size }}
      onClick={handlePoke}
      title={interactive && size >= 56 ? 'Bấm vào bé Mochi nhé!' : undefined}
    >
      {cheer && <span className={styles.cheerBubble}>{cheer}</span>}
      {poked && size >= 56 && (
        <span className={styles.pokeHearts} aria-hidden="true">
          <span>💖</span>
          <span>✨</span>
        </span>
      )}

      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={styles.svg}
        role="img"
        aria-label={`Mochi mascot (${activeMood}, ${skin})`}
      >
        {/* Synced ground shadow */}
        <ellipse
          className={styles.shadow}
          cx="60"
          cy="108"
          rx="34"
          ry="7"
          fill="#E8D7E4"
          fillOpacity="0.58"
        />

        {/* Twinkling sparkles */}
        {(activeMood === 'celebrating' ||
          activeMood === 'rich' ||
          skin === 'astronaut' ||
          skin === 'tet') && (
          <g>
            <path
              className={styles.sparkleA}
              d="M18 28L21 20L24 28L32 31L24 34L21 42L18 34L10 31L18 28Z"
              fill="#FFD166"
            />
            <path
              className={styles.sparkleB}
              d="M97 22L99 16L101 22L107 24L101 26L99 32L97 26L91 24L97 22Z"
              fill="#F28BA8"
            />
            <circle className={styles.sparkleC} cx="104" cy="48" r="3.5" fill="#98E2C6" />
          </g>
        )}

        {/* Thinking bubble */}
        {activeMood === 'thinking' && (
          <g className={styles.thinkBubble}>
            <circle cx="96" cy="24" r="8" fill="#EFE9FE" stroke="#C5B4E3" strokeWidth="2" />
            <circle cx="88" cy="37" r="4" fill="#EFE9FE" stroke="#C5B4E3" strokeWidth="1.5" />
            <text x="93" y="28" fill="#8B6FE0" fontSize="11" fontWeight="800">
              ?
            </text>
          </g>
        )}

        {/* Sleeping floating Zzz */}
        {activeMood === 'sleeping' && (
          <text className={styles.sleepZzz} x="84" y="28" fill="#A78BFA" fontSize="13" fontWeight="800">
            zZ
          </text>
        )}

        {/* Main squishy animated body group */}
        <g className={styles.bodyGroup}>
          {/* Swaying head accessory */}
          <g className={styles.headAccessory}>
            {skin === 'noel' ? (
              <g>
                <path d="M35 34C42 12 72 8 88 26L82 36H35Z" fill="#E85D75" />
                <rect x="33" y="30" width="54" height="9" rx="4.5" fill="#FFFFFF" stroke="#E8D2E1" strokeWidth="1.5" />
                <circle cx="89" cy="25" r="6" fill="#FFFFFF" stroke="#E8D2E1" strokeWidth="1.5" />
              </g>
            ) : skin === 'tet' ? (
              <g>
                <ellipse cx="60" cy="31" rx="26" ry="9" fill="#E64A4A" stroke="#FFD166" strokeWidth="2.5" />
                <circle cx="60" cy="30" r="4.5" fill="#FFD166" />
              </g>
            ) : skin === 'sakura' ? (
              <g>
                <circle cx="60" cy="22" r="5" fill="#F8A1C4" />
                <circle cx="67" cy="26" r="5" fill="#F8A1C4" />
                <circle cx="53" cy="26" r="5" fill="#F8A1C4" />
                <circle cx="60" cy="26" r="3" fill="#FFD166" />
              </g>
            ) : skin === 'astronaut' ? (
              <g>
                <line x1="60" y1="26" x2="60" y2="11" stroke="#A78BFA" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="60" cy="10" r="4.2" fill="#FFD166" />
              </g>
            ) : (
              <>
                <path d="M60 29C60 22 66 15 73 16C72 23 67 28 60 29Z" fill={skin === 'matcha' ? '#4CAF50' : '#7EDBB5'} />
                <path d="M60 29C58 23 52 19 47 21C49 26 54 29 60 29Z" fill={skin === 'matcha' ? '#81C784' : '#A5E8CC'} />
              </>
            )}
          </g>

          {/* Mochi squishy torso */}
          <path
            d="M22 76C22 48 35 28 60 28C85 28 98 48 98 76C98 94 84 102 60 102C36 102 22 94 22 76Z"
            fill={bodyFill}
            stroke={strokeColor}
            strokeWidth="3"
          />

          {/* Matcha powder dusting */}
          {skin === 'matcha' && (
            <path
              d="M32 45C40 34 50 30 60 30C70 30 80 34 88 45C80 42 72 46 60 44C48 46 40 42 32 45Z"
              fill="#81C784"
              fillOpacity="0.45"
            />
          )}

          {/* Astronaut helmet visor */}
          {skin === 'astronaut' && (
            <ellipse
              cx="60"
              cy="66"
              rx="32"
              ry="24"
              fill="#A8D8EA"
              fillOpacity="0.22"
              stroke="#9B82E8"
              strokeWidth="2.5"
            />
          )}

          {/* Pastel ear blush */}
          <ellipse cx="38" cy="38" rx="7" ry="4" transform="rotate(-24 38 38)" fill={earAccent} fillOpacity="0.42" />
          <ellipse cx="82" cy="38" rx="7" ry="4" transform="rotate(24 82 38)" fill={earAccent} fillOpacity="0.42" />

          {/* Animated Left & Right Paws */}
          <g className={styles.pawLeft}>
            {activeMood === 'waving' ? (
              <ellipse cx="26" cy="64" rx="8" ry="6" transform="rotate(-35 26 64)" fill={bodyFill} stroke={strokeColor} strokeWidth="2.5" />
            ) : activeMood === 'celebrating' ? (
              <ellipse cx="24" cy="58" rx="8" ry="6" transform="rotate(-40 24 58)" fill={bodyFill} stroke={strokeColor} strokeWidth="2.5" />
            ) : (
              <ellipse cx="30" cy="80" rx="7" ry="5" fill={bodyFill} stroke={strokeColor} strokeWidth="2.5" />
            )}
          </g>

          <g className={styles.pawRight}>
            {activeMood === 'celebrating' ? (
              <ellipse cx="96" cy="58" rx="8" ry="6" transform="rotate(40 96 58)" fill={bodyFill} stroke={strokeColor} strokeWidth="2.5" />
            ) : (
              <ellipse cx="90" cy="80" rx="7" ry="5" fill={bodyFill} stroke={strokeColor} strokeWidth="2.5" />
            )}
          </g>

          {/* Noel cozy scarf */}
          {skin === 'noel' && (
            <g>
              <path d="M30 82C45 89 75 89 90 82L87 90C73 96 47 96 33 90Z" fill="#E85D75" />
              <rect x="70" y="85" width="9" height="14" rx="3" fill="#48C79B" />
            </g>
          )}

          {/* Rosy cheeks with warm glow */}
          <g className={styles.cheeks}>
            <ellipse cx="37" cy="72" rx="7" ry="4.5" fill="#F7A8B8" fillOpacity="0.7" />
            <ellipse cx="83" cy="72" rx="7" ry="4.5" fill="#F7A8B8" fillOpacity="0.7" />
          </g>

          {/* Blinking Eyes */}
          <g className={styles.eyesGroup}>
            {activeMood === 'celebrating' ? (
              <>
                <path d="M40 64C42 58.5 48 58.5 50 64" stroke="#3B3049" strokeWidth="3" strokeLinecap="round" />
                <path d="M70 64C72 58.5 78 58.5 80 64" stroke="#3B3049" strokeWidth="3" strokeLinecap="round" />
              </>
            ) : activeMood === 'sleeping' ? (
              <>
                <path d="M40 64C42 67 48 67 50 64" stroke="#3B3049" strokeWidth="2.8" strokeLinecap="round" />
                <path d="M70 64C72 67 78 67 80 64" stroke="#3B3049" strokeWidth="2.8" strokeLinecap="round" />
              </>
            ) : activeMood === 'worried' ? (
              <>
                <circle cx="45" cy="63" r="4.2" fill="#3B3049" />
                <circle cx="75" cy="63" r="4.2" fill="#3B3049" />
                <circle cx="43.5" cy="61.5" r="1.4" fill="#FFFFFF" />
                <circle cx="73.5" cy="61.5" r="1.4" fill="#FFFFFF" />
                <path d="M39 55L49 57" stroke="#756887" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M81 55L71 57" stroke="#756887" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="45" cy="63" r="4.5" fill="#3B3049" />
                <circle cx="75" cy="63" r="4.5" fill="#3B3049" />
                <circle cx="43.5" cy="61.2" r="1.6" fill="#FFFFFF" />
                <circle cx="73.5" cy="61.2" r="1.6" fill="#FFFFFF" />
              </>
            )}
          </g>

          {/* Mouth */}
          {activeMood === 'worried' ? (
            <path d="M54 75C57 72 63 72 66 75" stroke="#3B3049" strokeWidth="2.6" strokeLinecap="round" />
          ) : activeMood === 'thinking' ? (
            <ellipse cx="60" cy="74" rx="3.2" ry="2.4" fill="#3B3049" />
          ) : activeMood === 'celebrating' ? (
            <path d="M52 70C54 78 66 78 68 70Z" fill="#F28BA8" stroke="#3B3049" strokeWidth="2.2" />
          ) : (
            <path d="M53 71C56 75.5 64 75.5 67 71" stroke="#3B3049" strokeWidth="2.6" strokeLinecap="round" />
          )}

          {/* Tết red envelope or Rich coin */}
          {skin === 'tet' ? (
            <g transform="translate(49, 80)">
              <rect x="0" y="0" width="22" height="17" rx="3" fill="#E64A4A" stroke="#FFD166" strokeWidth="1.5" />
              <circle cx="11" cy="8.5" r="4" fill="#FFD166" />
            </g>
          ) : activeMood === 'rich' ? (
            <g transform="translate(47, 81)">
              <circle cx="13" cy="11" r="9.5" fill="#FFD166" stroke="#E8A92B" strokeWidth="2" />
              <text x="9.5" y="15" fill="#7A4F01" fontSize="11" fontWeight="800">
                ₫
              </text>
            </g>
          ) : null}
        </g>
      </svg>
    </span>
  );
};
