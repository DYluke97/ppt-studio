import React, { useState } from 'react';
import {
  ArrowRight,
  FolderOpen,
  Palette,
  Plus,
  Presentation,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { OrderSummary, ProjectType } from '@shared/types';
import { AnimatedBackground } from './ui/AnimatedBackground';
import { AnimatedNumber } from './ui/AnimatedNumber';
import { BorderTrail } from './ui/BorderTrail';
import Grainient from './ui/Grainient';
import Silk from './ui/Silk';
import { Spotlight } from './ui/Spotlight';
import { TextReveal } from './ui/TextReveal';
import { TextureButton } from './ui/TextureButton';
import { TextureCard } from './ui/TextureCard';
import Waves from './ui/Waves';

type HubBackdropMode = 'grainient' | 'waves' | 'silk';

interface DesignHubLandingProps {
  orders: OrderSummary[];
  archivedProjects: OrderSummary[];
  onEnterWorkspace: (type: ProjectType, startNew?: boolean) => void;
  onSelectProject: (slug: string, type: ProjectType) => void;
}

const BACKDROP_STORAGE_KEY = 'design_studio_hub_backdrop';

const BACKDROP_MODES: Array<{ id: HubBackdropMode; label: string }> = [
  { id: 'grainient', label: '流光纸绸' },
  { id: 'waves', label: '地形波纹' },
  { id: 'silk', label: '暗房光绸' },
];

export const DesignHubLanding: React.FC<DesignHubLandingProps> = ({
  orders,
  archivedProjects,
  onEnterWorkspace,
  onSelectProject,
}) => {
  const [hoveredPortal, setHoveredPortal] = useState<ProjectType | null>(null);
  const [backdrop, setBackdrop] = useState<HubBackdropMode>(() => {
    try {
      const saved = localStorage.getItem(BACKDROP_STORAGE_KEY);
      if (saved === 'grainient' || saved === 'waves' || saved === 'silk') return saved;
    } catch {
      // ignore storage errors
    }
    return 'grainient';
  });

  const handleSelectBackdrop = (mode: HubBackdropMode) => {
    setBackdrop(mode);
    try {
      localStorage.setItem(BACKDROP_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const pptActive = orders.filter((o) => o.projectType !== 'design');
  const pptArchive = archivedProjects.filter((o) => o.projectType !== 'design');
  const designActive = orders.filter((o) => o.projectType === 'design');
  const designArchive = archivedProjects.filter((o) => o.projectType === 'design');

  const isDarkroom = backdrop === 'silk';

  // Reactive mineral palettes responding softly to hovered portal (lightMode=false preserves exact editorial pigments)
  const grainientColors =
    hoveredPortal === 'ppt'
      ? ['#F5F3EE', '#D8E4F8', '#8FB0EC', '#C8D9F6', '#F4F1EA']
      : hoveredPortal === 'design'
        ? ['#F6F2EC', '#F2DFD3', '#E4A88E', '#EED3C5', '#F6F1E9']
        : ['#F6F3EC', '#DCE5F6', '#9DB7E8', '#E5C3B0', '#F5EFE6'];

  const wavesAccent =
    hoveredPortal === 'ppt'
      ? '#16449E'
      : hoveredPortal === 'design'
        ? '#B93B1A'
        : '#4A6396';

  const silkColor =
    hoveredPortal === 'ppt'
      ? '#1A2438'
      : hoveredPortal === 'design'
        ? '#2C1C18'
        : '#1C2029';

  const silkSheen =
    hoveredPortal === 'ppt'
      ? '#5684DB'
      : hoveredPortal === 'design'
        ? '#D96A46'
        : '#7A88A8';

  return (
    <div className={`atelier-hub-shell atelier-hub-shell--${backdrop}`}>
      {/* Live React Bits WebGL2 Shader Backdrop Layer */}
      <div className="atelier-hub-backdrop" aria-hidden="true">
        {backdrop === 'grainient' ? (
          <Grainient
            colors={grainientColors}
            type="linear"
            angle={126}
            bands={1.45}
            speed={0.34}
            flow={1.18}
            scale={1.12}
            softness={0.86}
            silk={0.86}
            grainAmount={0.072}
            grainSize={1.25}
            grainAnimated={false}
            contrast={1.05}
            saturation={1.06}
            interactive
            stir={0.55}
            clickSwirl
            intro={false}
            lightMode={false}
          />
        ) : backdrop === 'waves' ? (
          <Waves
            backgroundColor="#F2EFE9"
            lineColor="#BDB5A6"
            accentColor={wavesAccent}
            spacing={16}
            lineWidth={1.05}
            rotation={78}
            amplitude={46}
            scale={0.82}
            twist={1.18}
            speed={0.46}
            mouseInteraction
            mouseRadius={220}
            mouseStrength={0.85}
            clickRipple
            fade={0.28}
            intro={false}
            opacity={0.76}
            lightMode={false}
          />
        ) : (
          <Silk
            color={silkColor}
            sheenColor={silkSheen}
            speed={2.2}
            scale={1.25}
            rotation={0.35}
            sheen={0.64}
            depth={0.62}
            glow={0.38}
            noiseIntensity={0.45}
            mouseInteraction
            interactionStrength={0.65}
            clickRipple
            intro={false}
          />
        )}

        {/* Whisper-quiet Architectural Studio Framing Lines */}
        <div className="atelier-stage-frame">
          <span className="atelier-reg-mark tl" />
          <span className="atelier-reg-mark tr" />
          <span className="atelier-reg-mark bl" />
          <span className="atelier-reg-mark br" />
        </div>
      </div>

      {/* Main Centered Dual-Portal Stage */}
      <div className="atelier-hub-canvas">
        <TextReveal className="atelier-hub-header">
          <h1 className="atelier-hub-title">Design 设计台</h1>
        </TextReveal>

        <section className="atelier-portal-grid" aria-label="双工作台入口">
          {/* Portal 01 — PPT Presentation Workbench */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            onMouseEnter={() => setHoveredPortal('ppt')}
            onMouseLeave={() => setHoveredPortal((p) => (p === 'ppt' ? null : p))}
          >
            <TextureCard
              variant="portal-ppt"
              className={`atelier-portal-outer ${isDarkroom ? 'is-darkroom' : 'is-frosted'}`}
            >
              <Spotlight size={320} tone="cobalt" />
              {hoveredPortal === 'ppt' ? (
                <BorderTrail size={92} tone="cobalt" duration={4.5} />
              ) : null}

              <svg
                className="atelier-portal-blueprint"
                viewBox="0 0 220 140"
                fill="none"
                aria-hidden="true"
              >
                <rect x="26" y="18" width="168" height="96" rx="4" stroke="currentColor" strokeWidth="1" />
                <line x1="26" y1="42" x2="194" y2="42" stroke="currentColor" strokeWidth="0.75" strokeDasharray="3 3" />
                <line x1="128" y1="42" x2="128" y2="114" stroke="currentColor" strokeWidth="0.75" />
                <rect x="40" y="56" width="72" height="8" rx="1.5" fill="currentColor" fillOpacity="0.16" />
                <rect x="40" y="72" width="52" height="5" rx="1" fill="currentColor" fillOpacity="0.1" />
                <rect x="142" y="56" width="38" height="44" rx="2" stroke="currentColor" strokeWidth="0.8" />
              </svg>

              <div className="atelier-portal-inner">
                <div className="atelier-portal-head">
                  <div className="atelier-portal-badge-icon is-ppt">
                    <Presentation size={22} strokeWidth={1.75} />
                  </div>
                  <span className="atelier-path-pill is-ppt mono">
                    <FolderOpen size={11} />
                    projects/
                  </span>
                </div>

                <div className="atelier-portal-body">
                  <h2 className="atelier-portal-title">PPT 演示工作台</h2>
                  <div className="atelier-portal-metrics">
                    <div className="atelier-metric-pair">
                      <span className="atelier-metric-num">
                        <AnimatedNumber value={pptActive.length} />
                      </span>
                      <span className="atelier-metric-lbl">进行中</span>
                    </div>
                    <span className="atelier-metric-sep" aria-hidden="true" />
                    <div className="atelier-metric-pair">
                      <span className="atelier-metric-num muted">
                        <AnimatedNumber value={pptArchive.length} />
                      </span>
                      <span className="atelier-metric-lbl">归档</span>
                    </div>
                    {pptActive[0] ? (
                      <button
                        type="button"
                        className="atelier-resume-btn"
                        onClick={() => onSelectProject(pptActive[0].slug, 'ppt')}
                      >
                        继续：{pptActive[0].topic.slice(0, 12)}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="atelier-portal-actions">
                  <TextureButton
                    variant="cobalt"
                    size="lg"
                    onClick={() => onEnterWorkspace('ppt', false)}
                  >
                    <span>进入工作台</span>
                    <ArrowRight size={14} />
                  </TextureButton>
                  <TextureButton
                    variant={isDarkroom ? 'ink' : 'paper'}
                    size="lg"
                    onClick={() => onEnterWorkspace('ppt', true)}
                  >
                    <Plus size={14} />
                    <span>新建 PPT</span>
                  </TextureButton>
                </div>
              </div>
            </TextureCard>
          </motion.div>

          {/* Portal 02 — Visual Design Workbench */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            onMouseEnter={() => setHoveredPortal('design')}
            onMouseLeave={() => setHoveredPortal((p) => (p === 'design' ? null : p))}
          >
            <TextureCard
              variant="portal-design"
              className={`atelier-portal-outer ${isDarkroom ? 'is-darkroom' : 'is-frosted'}`}
            >
              <Spotlight size={320} tone="vermilion" />
              {hoveredPortal === 'design' ? (
                <BorderTrail size={92} tone="vermilion" duration={4.5} />
              ) : null}

              <svg
                className="atelier-portal-blueprint is-design"
                viewBox="0 0 220 140"
                fill="none"
                aria-hidden="true"
              >
                <rect x="74" y="16" width="84" height="108" rx="2" stroke="currentColor" strokeWidth="1" />
                <path d="M64 16H70M74 6V12M162 16H168M158 6V12M64 124H70M74 128V134M162 124H168M158 128V134" stroke="currentColor" strokeWidth="1" />
                <circle cx="116" cy="60" r="22" stroke="currentColor" strokeWidth="0.85" />
                <line x1="88" y1="98" x2="144" y2="98" stroke="currentColor" strokeWidth="1" />
                <line x1="98" y1="108" x2="134" y2="108" stroke="currentColor" strokeWidth="0.75" strokeOpacity="0.6" />
              </svg>

              <div className="atelier-portal-inner">
                <div className="atelier-portal-head">
                  <div className="atelier-portal-badge-icon is-design">
                    <Palette size={22} strokeWidth={1.75} />
                  </div>
                  <span className="atelier-path-pill is-design mono">
                    <FolderOpen size={11} />
                    design_projects/
                  </span>
                </div>

                <div className="atelier-portal-body">
                  <div className="atelier-portal-title-row">
                    <h2 className="atelier-portal-title">视觉设计工作台</h2>
                    <span className="atelier-mode-tag">免骨架</span>
                  </div>
                  <div className="atelier-portal-metrics">
                    <div className="atelier-metric-pair">
                      <span className="atelier-metric-num">
                        <AnimatedNumber value={designActive.length} />
                      </span>
                      <span className="atelier-metric-lbl">进行中</span>
                    </div>
                    <span className="atelier-metric-sep" aria-hidden="true" />
                    <div className="atelier-metric-pair">
                      <span className="atelier-metric-num muted">
                        <AnimatedNumber value={designArchive.length} />
                      </span>
                      <span className="atelier-metric-lbl">归档</span>
                    </div>
                    {designActive[0] ? (
                      <button
                        type="button"
                        className="atelier-resume-btn is-design"
                        onClick={() => onSelectProject(designActive[0].slug, 'design')}
                      >
                        继续：{designActive[0].topic.slice(0, 12)}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="atelier-portal-actions">
                  <TextureButton
                    variant="vermilion"
                    size="lg"
                    onClick={() => onEnterWorkspace('design', false)}
                  >
                    <span>进入工作台</span>
                    <ArrowRight size={14} />
                  </TextureButton>
                  <TextureButton
                    variant={isDarkroom ? 'ink' : 'paper'}
                    size="lg"
                    onClick={() => onEnterWorkspace('design', true)}
                  >
                    <Plus size={14} />
                    <span>新建视觉设计</span>
                  </TextureButton>
                </div>
              </div>
            </TextureCard>
          </motion.div>
        </section>
      </div>

      {/* Whisper-quiet Atmosphere Switcher Dock */}
      <div className="atelier-backdrop-switcher" role="group" aria-label="入口背景氛围切换">
        <div className={`atelier-backdrop-rail ${isDarkroom ? 'is-darkroom' : ''}`}>
          <AnimatedBackground
            activeId={backdrop}
            className={`atelier-backdrop-pill ${isDarkroom ? 'is-darkroom' : ''}`}
          >
            {BACKDROP_MODES.map((m) => (
              <button
                key={m.id}
                data-id={m.id}
                type="button"
                className={`atelier-backdrop-btn ${backdrop === m.id ? 'is-active' : ''} ${
                  isDarkroom ? 'is-darkroom' : ''
                }`}
                onClick={() => handleSelectBackdrop(m.id)}
              >
                {m.label}
              </button>
            ))}
          </AnimatedBackground>
        </div>
      </div>
    </div>
  );
};
