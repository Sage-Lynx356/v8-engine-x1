# V8-X1 PRO

90° 十字曲轴 V8 发动机 3D 实时拆解与四冲程点火交互可视化。

- 在线演示：https://sage-lynx356.github.io/v8-engine-x1/
- 点火顺序：`1-8-4-3-6-5-7-2`（Cross-Plane `0° / 90° / 270° / 180°`）
- 功能：14 大总成模块筛选与聚焦、一键拆解 / 爆炸序列、转速与油门负荷联动、四种燃料模式（95# / 98# / E85 / 竞速甲醇）、实时 720° 压力曲线与点火指示条、缸体透明剖面切换、四冲程慢放与 PNG 快照导出。

## 本地构建

```bash
npm install
node build.mjs
```

输出为自包含单文件 `dist/index.html` 及 GitHub Pages 入口 `index.html`。
