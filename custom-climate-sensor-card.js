import {
  LitElement,
  html,
  css,
} from "https://unpkg.com/lit-element@2.4.0/lit-element.js?module";

// ==========================================
// THE EDITOR
// ==========================================
class CustomClimateSensorCardEditor extends LitElement {
  static get properties() {
    return {
      hass: {},
      _config: {},
    };
  }

  setConfig(config) {
    this._config = config;
  }

  _valueChanged(ev) {
    if (!this._config || !this.hass) return;
    const target = ev.target;
    if (this[`_${target.configValue}`] === target.value) return;
    if (target.configValue) {
      if (target.value === "") {
        const tmpConfig = { ...this._config };
        delete tmpConfig[target.configValue];
        this._config = tmpConfig;
      } else {
        this._config = {
          ...this._config,
          [target.configValue]: target.checked !== undefined ? target.checked : target.value,
        };
      }
    }
    const event = new CustomEvent("config-changed", {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    });
    this.dispatchEvent(event);
  }

  render() {
    if (!this.hass || !this._config) return html``;

    return html`
      <div class="card-config">
        <h3>Mode: Thermostat (Interactive)</h3>
        <ha-entity-picker
          .hass=${this.hass}
          .value=${this._config.climate_entity}
          .configValue=${"climate_entity"}
          domain-filter="climate"
          label="Climate Entity (Heizung)"
          @value-changed=${this._valueChanged}
          allow-custom-entity
        ></ha-entity-picker>

        <h3>Mode: Sensor Display (Read-only)</h3>
        <p style="font-size: 12px; color: var(--secondary-text-color);">If you select a Climate entity above, these sensors are optional.</p>
        <ha-entity-picker
          .hass=${this.hass}
          .value=${this._config.temp_entity}
          .configValue=${"temp_entity"}
          domain-filter="sensor"
          label="Temperature Sensor"
          @value-changed=${this._valueChanged}
          allow-custom-entity
        ></ha-entity-picker>
        
        <ha-entity-picker
          .hass=${this.hass}
          .value=${this._config.hum_entity}
          .configValue=${"hum_entity"}
          domain-filter="sensor"
          label="Humidity Sensor"
          @value-changed=${this._valueChanged}
          allow-custom-entity
        ></ha-entity-picker>

        <h3>Appearance</h3>
        <paper-input
          label="Room Name (e.g. WOHNZIMMER)"
          .value=${this._config.name || ""}
          .configValue=${"name"}
          @value-changed=${this._valueChanged}
        ></paper-input>
      </div>
    `;
  }
}
customElements.define("custom-climate-sensor-card-editor", CustomClimateSensorCardEditor);


// ==========================================
// THE MAIN CARD
// ==========================================
class CustomClimateSensorCard extends LitElement {
  static get properties() {
    return {
      hass: {},
      config: {},
      _historyTemp: { state: true },
      _historyHum: { state: true },
    };
  }

  static getConfigElement() {
    return document.createElement("custom-climate-sensor-card-editor");
  }

  static getStubConfig() {
    return {};
  }

  setConfig(config) {
    this.config = config;
  }

  getCardSize() {
    return 4;
  }

  updated(changedProps) {
    super.updated(changedProps);
    if (changedProps.has('config') || (changedProps.has('hass') && !this._historyTemp && !this._historyHum)) {
      this._fetchHistory();
    }
  }

  async _fetchHistory() {
    if (!this.hass) return;

    let entities = [];
    if (this.config.temp_entity) entities.push(this.config.temp_entity);
    if (this.config.hum_entity) entities.push(this.config.hum_entity);

    if (entities.length === 0) return;

    // Cache to prevent spamming
    const now = new Date().getTime();
    if (this._lastFetch && now - this._lastFetch < 60000) return;
    this._lastFetch = now;

    const end = new Date();
    const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);

    const url = `history/period/${start.toISOString()}?filter_entity_id=${entities.join(',')}&end_time=${end.toISOString()}&minimal_response=true`;

    try {
      const response = await this.hass.callApi('GET', url);
      response.forEach(historyArray => {
        if (historyArray.length > 0) {
          const entityId = historyArray[0].entity_id;
          if (entityId === this.config.temp_entity) {
            this._historyTemp = historyArray;
          }
          if (entityId === this.config.hum_entity) {
            this._historyHum = historyArray;
          }
        }
      });
      this.requestUpdate();
    } catch (e) {
      console.warn("Failed to fetch history", e);
    }
  }

  _fireEvent(entity) {
    if (!entity) return;
    const event = new Event('hass-more-info', {
      bubbles: true,
      cancelable: false,
      composed: true,
    });
    event.detail = { entityId: entity };
    this.dispatchEvent(event);
  }

  _changeTemp(delta) {
    if (!this.config.climate_entity || !this.hass) return;
    const climateObj = this.hass.states[this.config.climate_entity];
    let currentTarget = parseFloat(climateObj.attributes.temperature);
    if (isNaN(currentTarget)) {
      currentTarget = parseFloat(climateObj.attributes.current_temperature) || 20;
    }
    let newTemp = currentTarget + delta;
    this.hass.callService('climate', 'set_temperature', {
      entity_id: this.config.climate_entity,
      temperature: newTemp
    });
  }

  _renderSparkline(historyData, colorMain) {
    const gradId = "grad" + colorMain.replace('#', '');
    
    if (!historyData || historyData.length < 2) {
      return html`
        <svg viewBox="0 0 100 30" class="mini-graph">
          <line x1="0" y1="25" x2="100" y2="25" stroke="${colorMain}" stroke-width="1.5" stroke-dasharray="2 2" opacity="0.3" />
        </svg>
      `;
    }

    const width = 100;
    const height = 30;
    const padding = 2;

    const pts = historyData
      .map(d => ({ t: new Date(d.last_changed).getTime(), v: parseFloat(d.state) }))
      .filter(d => !isNaN(d.v));

    if (pts.length < 2) {
      return html`
        <svg viewBox="0 0 100 30" class="mini-graph">
          <line x1="0" y1="25" x2="100" y2="25" stroke="${colorMain}" stroke-width="1.5" stroke-dasharray="2 2" opacity="0.3" />
        </svg>
      `;
    }

    const minT = pts[0].t;
    const maxT = pts[pts.length - 1].t || new Date().getTime();
    const timeSpan = maxT - minT || 1;

    let minV = Math.min(...pts.map(d => d.v));
    let maxV = Math.max(...pts.map(d => d.v));
    
    if (maxV === minV) {
      maxV += 1;
      minV -= 1;
    }
    const valSpan = maxV - minV;

    let pathD = "M 0 30 "; 
    let lineD = "";

    pts.forEach((pt, i) => {
      let x = ((pt.t - minT) / timeSpan) * width;
      let y = padding + (height - 2*padding) - (((pt.v - minV) / valSpan) * (height - 2*padding));
      
      x = Math.max(0, Math.min(width, x));
      y = Math.max(0, Math.min(height, y));

      if (i === 0) {
        pathD += `L ${x} ${y} `;
        lineD += `M ${x} ${y} `;
      } else {
        pathD += `L ${x} ${y} `;
        lineD += `L ${x} ${y} `;
      }
    });

    pathD += `L 100 30 Z`;

    return html`
      <svg viewBox="0 0 100 30" class="mini-graph">
        <defs>
          <linearGradient id="${gradId}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="${colorMain}" stop-opacity="0.4" />
            <stop offset="100%" stop-color="${colorMain}" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path d="${pathD}" fill="url(#${gradId})" />
        <path d="${lineD}" fill="none" stroke="${colorMain}" stroke-width="1.5" stroke-linejoin="round" />
      </svg>
    `;
  }

  render() {
    if (!this.hass || !this.config) {
      return html``;
    }

    const isClimate = !!this.config.climate_entity;
    const climateObj = isClimate ? this.hass.states[this.config.climate_entity] : null;
    const tempObj = this.config.temp_entity ? this.hass.states[this.config.temp_entity] : null;
    const humObj = this.config.hum_entity ? this.hass.states[this.config.hum_entity] : null;

    if (!climateObj && !tempObj) {
      return html`<ha-card><div class="card-content" style="padding: 16px;">Entity not found</div></ha-card>`;
    }

    // Determine values
    let currentTemp = 0;
    let targetTempRaw = null;
    let humValue = humObj ? parseFloat(humObj.state) : null;

    if (isClimate) {
      currentTemp = parseFloat(climateObj.attributes.current_temperature) || 0;
      targetTempRaw = climateObj.attributes.temperature;
    } else {
      currentTemp = parseFloat(tempObj.state) || 0;
    }

    let targetTempDisplay = targetTempRaw !== undefined && targetTempRaw !== null 
      ? parseFloat(targetTempRaw).toFixed(1) + '°' 
      : (isClimate && climateObj.state === 'off' ? 'Aus' : '--');

    const roomName = this.config.name || (isClimate ? climateObj.attributes.friendly_name : tempObj.attributes.friendly_name) || "ROOM";

    // Math for SVG
    const cx = 150;
    const cy = 130;
    const rTemp = 85;
    const pi = Math.PI;
    
    let tempRatio = (currentTemp - 10) / (35 - 10);
    tempRatio = Math.max(0, Math.min(1, tempRatio));
    const tempAngle = pi - (tempRatio * pi);
    const dotX = cx + rTemp * Math.cos(tempAngle);
    const dotY = cy - rTemp * Math.sin(tempAngle);
    const tempArcD = `M ${cx - rTemp} ${cy} A ${rTemp} ${rTemp} 0 0 1 ${cx + rTemp} ${cy}`;
    
    const rHum = 65;
    let innerRatio = humValue ? humValue / 100 : 0;
    innerRatio = Math.max(0, Math.min(1, innerRatio));
    const circumHum = pi * rHum;
    const dashHum = innerRatio * circumHum;
    const humArcD = `M ${cx - rHum} ${cy} A ${rHum} ${rHum} 0 0 1 ${cx + rHum} ${cy}`;

    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    return html`
      <ha-card>
        <div class="container">
          <!-- Top Left Info -->
          <div class="top-info" @click=${() => this._fireEvent(this.config.climate_entity || this.config.temp_entity)}>
            <div class="room-name">${roomName.toUpperCase()}</div>
          </div>

          <!-- Top Right Icons -->
          <div class="top-right">
            <div class="icons-row">
              <ha-icon icon="mdi:thermometer" style="color: #2196F3;" @click=${() => this._fireEvent(this.config.climate_entity || this.config.temp_entity)}></ha-icon>
              <ha-icon icon="mdi:history" style="color: #636366;"></ha-icon>
              ${humValue !== null ? html`<ha-icon icon="mdi:water-percent" style="color: #636366;" @click=${() => this._fireEvent(this.config.hum_entity)}></ha-icon>` : ""}
            </div>
            <div class="trend-row">
              <ha-icon icon="mdi:trending-up" style="color: #2196F3; width: 16px; height: 16px;"></ha-icon>
              <span>24h</span>
            </div>
          </div>

          <!-- Center Dial -->
          <div class="dial-container">
            <svg viewBox="0 0 300 160" class="dial-svg">
              <defs>
                <linearGradient id="tempGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#2196F3" />
                  <stop offset="100%" stop-color="#FF9800" />
                </linearGradient>
                <filter id="glow-strong" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="8" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
                <filter id="glow-soft" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              <path d="${tempArcD}" class="arc-glow" stroke="url(#tempGrad)" filter="url(#glow-strong)" />
              <path d="${tempArcD}" class="arc-main" stroke="url(#tempGrad)" />
              
              <circle cx="${dotX}" cy="${dotY}" r="5" fill="#fff" filter="url(#glow-soft)" />
              <circle cx="${dotX}" cy="${dotY}" r="3" fill="#fff" />
              <circle cx="${dotX}" cy="${dotY}" r="6" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="2" />

              <path d="${humArcD}" class="arc-bg" stroke="#2c2c2e" />
              <path d="${humArcD}" class="arc-fg" stroke="#00bcd4" filter="url(#glow-soft)"
                    stroke-dasharray="${circumHum}" stroke-dashoffset="${circumHum - dashHum}" />

              <text x="${cx - rTemp - 15}" y="${cy + 5}" class="svg-label" text-anchor="end">min</text>
              <text x="${cx + rTemp + 15}" y="${cy + 5}" class="svg-label" text-anchor="start">max</text>
              <text x="${cx - rHum + 10}" y="${cy + 20}" class="svg-label" text-anchor="end">0%</text>
              <text x="${cx + rHum - 10}" y="${cy + 20}" class="svg-label" text-anchor="start">100%</text>
            </svg>

            <div class="center-content">
              <div class="center-temp" @click=${() => this._fireEvent(this.config.climate_entity || this.config.temp_entity)}>${currentTemp.toFixed(1)}<span class="unit">°C</span></div>
              ${humValue !== null ? html`<div class="center-hum" @click=${() => this._fireEvent(this.config.hum_entity)}>${humValue.toFixed(0)}%</div>` : ""}
              <div class="center-trend"><ha-icon icon="mdi:trending-up"></ha-icon></div>
              <div class="center-time">${timeStr}</div>
            </div>
          </div>

          <!-- Bottom Graphs / Controls -->
          <div class="bottom-graphs">
            ${isClimate ? html`
              <div class="target-control">
                <ha-icon icon="mdi:minus" @click=${(e) => { e.stopPropagation(); this._changeTemp(-0.5); }}></ha-icon>
                <div class="target-val-wrapper" @click=${() => this._fireEvent(this.config.climate_entity)}>
                  <span class="target-label">Soll</span>
                  <span class="target-val">${targetTempDisplay}</span>
                </div>
                <ha-icon icon="mdi:plus" @click=${(e) => { e.stopPropagation(); this._changeTemp(0.5); }}></ha-icon>
              </div>
            ` : html`
              <div class="graph-box" @click=${() => this._fireEvent(this.config.temp_entity)}>
                <span class="graph-label">24h</span>
                ${this._renderSparkline(this._historyTemp, "#FF9800")}
              </div>
            `}
            
            ${humValue !== null ? html`
              <div class="graph-box right-align" @click=${() => this._fireEvent(this.config.hum_entity)}>
                ${this._renderSparkline(this._historyHum, "#2196F3")}
                <span class="graph-label">${timeStr}</span>
              </div>
            ` : html`<div></div>`}
          </div>
        </div>
      </ha-card>
    `;
  }

  static get styles() {
    return css`
      ha-card {
        background: linear-gradient(135deg, #182030 0%, #2b1822 100%);
        border-radius: 24px;
        box-shadow: 0 15px 35px rgba(0,0,0,0.5), inset 0 1px 1px rgba(255,255,255,0.05);
        border: 1px solid rgba(255,255,255,0.03);
        overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        color: #ffffff;
      }
      .container {
        position: relative;
        padding: 20px;
        height: 250px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .top-info {
        z-index: 10;
        cursor: pointer;
      }
      .room-name {
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 1.5px;
        color: #8e8e93;
        margin-bottom: 8px;
      }
      .top-right {
        position: absolute;
        top: 20px;
        right: 20px;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 12px;
      }
      .icons-row {
        display: flex;
        gap: 12px;
      }
      .icons-row ha-icon {
        cursor: pointer;
      }
      .trend-row {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 14px;
        color: #8e8e93;
      }
      .dial-container {
        position: absolute;
        top: 40px;
        left: 50%;
        transform: translateX(-50%);
        width: 100%;
        max-width: 350px;
        height: 180px;
        pointer-events: none;
      }
      .dial-svg {
        width: 100%;
        height: 100%;
        overflow: visible;
      }
      .arc-glow {
        fill: none;
        stroke-width: 14;
        stroke-linecap: round;
        opacity: 0.5;
      }
      .arc-main {
        fill: none;
        stroke-width: 8;
        stroke-linecap: round;
      }
      .arc-bg {
        fill: none;
        stroke-width: 6;
        stroke-linecap: round;
      }
      .arc-fg {
        fill: none;
        stroke-width: 6;
        stroke-linecap: round;
        transition: stroke-dashoffset 0.3s ease-out;
      }
      .svg-label {
        font-family: inherit;
        font-size: 11px;
        fill: #636366;
        font-weight: 500;
        pointer-events: none;
      }
      .center-content {
        position: absolute;
        bottom: 25px;
        left: 0;
        width: 100%;
        text-align: center;
        pointer-events: auto;
      }
      .center-temp {
        font-size: 38px;
        font-weight: 500;
        letter-spacing: -1px;
        text-shadow: 0 2px 10px rgba(0,0,0,0.5);
        cursor: pointer;
      }
      .center-temp .unit {
        font-size: 24px;
        color: #e5e5ea;
        margin-left: 2px;
      }
      .center-hum {
        font-size: 16px;
        color: #d1d1d6;
        margin-top: 4px;
        cursor: pointer;
      }
      .center-trend ha-icon {
        color: #FF9800;
        width: 18px;
        height: 18px;
        margin-top: 6px;
      }
      .center-time {
        font-size: 12px;
        color: #636366;
        margin-top: 4px;
      }
      .bottom-graphs {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        margin-top: auto;
        z-index: 10;
      }
      .graph-box {
        display: flex;
        align-items: flex-end;
        gap: 10px;
        cursor: pointer;
        opacity: 0.8;
        transition: opacity 0.2s;
      }
      .graph-box.right-align {
        flex-direction: row-reverse;
      }
      .graph-box:hover {
        opacity: 1;
      }
      .graph-label {
        font-size: 13px;
        color: #8e8e93;
        margin-bottom: 2px;
      }
      .mini-graph {
        width: 80px;
        height: 30px;
      }
      .target-control {
        display: flex;
        align-items: center;
        gap: 12px;
        background: rgba(0,0,0,0.25);
        padding: 6px 14px;
        border-radius: 16px;
        border: 1px solid rgba(255,255,255,0.05);
        box-shadow: inset 0 2px 4px rgba(0,0,0,0.3);
      }
      .target-control ha-icon {
        cursor: pointer;
        color: #8e8e93;
        width: 24px;
        height: 24px;
        transition: color 0.2s;
      }
      .target-control ha-icon:hover {
        color: #FF9800;
      }
      .target-val-wrapper {
        display: flex;
        flex-direction: column;
        align-items: center;
        cursor: pointer;
      }
      .target-label {
        font-size: 10px;
        color: #8e8e93;
        text-transform: uppercase;
        letter-spacing: 1px;
      }
      .target-val {
        font-size: 16px;
        font-weight: 600;
        color: #ffffff;
      }
    `;
  }
}

customElements.define("custom-climate-sensor-card", CustomClimateSensorCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "custom-climate-sensor-card",
  name: "Premium Climate Card",
  preview: true,
  description: "A breathtaking 3D-style Lovelace card for thermostat control and sensors.",
});
