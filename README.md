# Premium Climate Sensor Card

A breathtaking, modern 3D-style Lovelace custom card for Home Assistant, featuring dynamic neon glow arcs, neumorphic backgrounds, and interactive sections for temperature and humidity.

## Features
- **Dynamic Temperature Arc**: A beautiful blue-to-orange gradient arc that shows the current temperature with a soft neon glow.
- **Humidity Arc**: A secondary inner arc for humidity.
- **Neumorphism Design**: Deep, sleek gradients and soft shadows for a premium 3D look.
- **Interactive**: Click on the temperature, humidity, or mini-graphs to instantly open the native Home Assistant history dialogs.

## Installation via HACS

1. Go to HACS -> Frontend.
2. Click the three dots in the top right corner -> **Custom repositories**.
3. Add the URL of this repository and select **Dashboard** as category.
4. Click **Download** and reload your browser.

## Configuration

Add the card to your dashboard via the raw configuration editor or UI:

```yaml
type: custom:custom-climate-sensor-card
temp_entity: sensor.your_temperature_sensor
hum_entity: sensor.your_humidity_sensor
name: WOHNZIMMER
```

Enjoy your premium dashboard!
