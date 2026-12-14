import {
  ArcType,
  Cartesian2,
  Cartesian3,
  Color,
  Ion,
  ImageryLayer,
  LabelCollection,
  LabelStyle,
  Material,
  NearFarScalar,
  OpenStreetMapImageryProvider,
  PointPrimitiveCollection,
  PolylineCollection,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  VerticalOrigin,
  Viewer,
  defined,
  type PointPrimitive,
} from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';

type XYZ = { x: number; y: number; z: number };

const COLOR_DEFAULT = Color.fromCssColorString('#4fd1ff');
const COLOR_SELECTED = Color.fromCssColorString('#ffd84f');

export class Globe {
  readonly viewer: Viewer;
  private points: PointPrimitiveCollection;
  private orbit: PolylineCollection;
  private labels: LabelCollection;
  private pointByIndex: PointPrimitive[] = [];
  private selected = -1;

  constructor(container: HTMLElement, onPick: (index: number | null) => void) {
    // No Cesium Ion: OSM imagery, ellipsoid terrain, no Ion-backed widgets.
    Ion.defaultAccessToken = '';
    this.viewer = new Viewer(container, {
      baseLayer: new ImageryLayer(
        new OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' }),
      ),
      baseLayerPicker: false,
      geocoder: false,
      timeline: false,
      animation: false,
      sceneModePicker: true,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      // Accept software/low-power WebGL instead of refusing to start.
      contextOptions: { webgl: { failIfMajorPerformanceCaveat: false, powerPreference: 'default' } },
    });
    this.viewer.scene.globe.enableLighting = false;

    const prims = this.viewer.scene.primitives;
    this.orbit = prims.add(new PolylineCollection());
    this.points = prims.add(new PointPrimitiveCollection());
    this.labels = prims.add(new LabelCollection());

    const handler = new ScreenSpaceEventHandler(this.viewer.scene.canvas);
    handler.setInputAction((e: { position: Cartesian2 }) => {
      const picked = this.viewer.scene.pick(e.position);
      if (defined(picked) && picked.collection === this.points && typeof picked.id === 'number') {
        onPick(picked.id);
      } else {
        onPick(null);
      }
    }, ScreenSpaceEventType.LEFT_CLICK);

    // Pointer cursor when hovering a satellite.
    handler.setInputAction((e: { endPosition: Cartesian2 }) => {
      const picked = this.viewer.scene.pick(e.endPosition);
      const over = defined(picked) && picked.collection === this.points;
      this.viewer.canvas.style.cursor = over ? 'pointer' : '';
    }, ScreenSpaceEventType.MOUSE_MOVE);
  }

  setSatelliteCount(n: number) {
    this.clearSelection();
    this.points.removeAll();
    this.pointByIndex = [];
    for (let i = 0; i < n; i++) {
      this.pointByIndex.push(
        this.points.add({
          id: i,
          position: Cartesian3.ZERO,
          pixelSize: 5,
          color: COLOR_DEFAULT,
          outlineColor: Color.BLACK,
          outlineWidth: 1,
          scaleByDistance: new NearFarScalar(1e6, 1.6, 4e7, 0.7),
          show: false,
        }),
      );
    }
  }

  updatePosition(index: number, p: XYZ | null) {
    const pt = this.pointByIndex[index];
    if (!pt) return;
    if (!p) {
      pt.show = false;
      return;
    }
    pt.position = new Cartesian3(p.x, p.y, p.z);
    pt.show = true;
    if (index === this.selected && this.labels.length) {
      this.labels.get(0).position = pt.position;
    }
  }

  select(index: number, name: string) {
    this.clearSelection();
    const pt = this.pointByIndex[index];
    if (!pt) return;
    this.selected = index;
    pt.color = COLOR_SELECTED;
    pt.pixelSize = 10;
    this.labels.add({
      position: pt.position,
      text: name,
      font: '14px sans-serif',
      fillColor: Color.WHITE,
      outlineColor: Color.BLACK,
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: VerticalOrigin.BOTTOM,
      pixelOffset: new Cartesian2(0, -12),
    });
  }

  clearSelection() {
    const pt = this.pointByIndex[this.selected];
    if (pt) {
      pt.color = COLOR_DEFAULT;
      pt.pixelSize = 5;
    }
    this.selected = -1;
    this.labels.removeAll();
    this.orbit.removeAll();
  }

  setOrbit(points: XYZ[]) {
    this.orbit.removeAll();
    if (points.length < 2) return;
    this.orbit.add({
      positions: points.map((p) => new Cartesian3(p.x, p.y, p.z)),
      width: 2,
      arcType: ArcType.NONE,
      material: Material.fromType('Color', { color: COLOR_SELECTED.withAlpha(0.8) }),
    });
  }

  flyTo(p: XYZ) {
    const pos = new Cartesian3(p.x, p.y, p.z);
    // Look from further out along the same radial line.
    const dest = Cartesian3.multiplyByScalar(
      Cartesian3.normalize(pos, new Cartesian3()),
      Cartesian3.magnitude(pos) + 1.2e7,
      new Cartesian3(),
    );
    this.viewer.camera.flyTo({ destination: dest, duration: 1.5 });
  }
}
