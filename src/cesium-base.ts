// Must be imported before 'cesium' so it can locate its Workers/Assets/Widgets.
declare const __CESIUM_BASE_URL__: string;
(window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = __CESIUM_BASE_URL__;

export {};
