import React from 'react';

// 7. Interactive Creative Lab Stage Hero Artwork
export function LabHeroArtisticCanvas() {
  return (
    <div className="sds-creative-hero-art">
      <div className="sds-creative-hero-glow" aria-hidden="true" />
      <div className="sds-creative-stage-card">
        <div className="sds-creative-stage-card__header">
          <div className="sds-stage-pill">
            <span className="sds-stage-dot" />
            <span>CREATIVE LAB ACTIVE</span>
          </div>
          <span className="sds-stage-fps">60 FPS • SYSTEM ONLINE</span>
        </div>

        {/* Center Orbital Hologram */}
        <div className="sds-creative-stage__center">
          <div className="sds-orbital-ring sds-orbital-ring--outer" />
          <div className="sds-orbital-ring sds-orbital-ring--middle" />
          <div className="sds-orbital-ring sds-orbital-ring--inner" />

          <div className="sds-stage-core">
            <div className="sds-stage-core__inner">
              <span className="sds-stage-core__label">STEM</span>
              <strong>INVENT</strong>
            </div>
          </div>

          {/* Floating Badges */}
          <div className="sds-floating-node sds-floating-node--1">
            <span className="sds-fnode-dot sds-fnode-dot--cyan" />
            <span>Robotics Rover</span>
          </div>

          <div className="sds-floating-node sds-floating-node--2">
            <span className="sds-fnode-dot sds-fnode-dot--purple" />
            <span>ESP32 IoT</span>
          </div>

          <div className="sds-floating-node sds-floating-node--3">
            <span className="sds-fnode-dot sds-fnode-dot--amber" />
            <span>Python AI</span>
          </div>

          <div className="sds-floating-node sds-floating-node--4">
            <span className="sds-fnode-dot sds-fnode-dot--emerald" />
            <span>Smart Agri</span>
          </div>
        </div>

        {/* Bottom Metrics Bar */}
        <div className="sds-creative-stage-card__footer">
          <div className="sds-stage-stat">
            <small>LEARNING PATHWAYS</small>
            <strong>04 AGE STAGES</strong>
          </div>
          <div className="sds-stage-stat">
            <small>HANDS-ON KITS</small>
            <strong>ARDUINO &amp; ESP32</strong>
          </div>
          <div className="sds-stage-stat">
            <small>METHODOLOGY</small>
            <strong>BUILD &amp; INNOVATE</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
