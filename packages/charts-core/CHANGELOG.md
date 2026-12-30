# @tanstack/charts

## 1.7.2

### Patch Changes

- [#308](https://github.com/TanStack/charts/pull/308) [`51e53c4`](https://github.com/TanStack/charts/commit/51e53c43629c5cde364674f1db05b447553b4206) - Keep viewport clipping resources visible when focus marks are filtered, so the focused overlay stays visible in static and motion SVG renderers.

## 1.7.1

### Patch Changes

- [#304](https://github.com/TanStack/charts/pull/304) [`8b8b161`](https://github.com/TanStack/charts/commit/8b8b1614e1c400945a3b469c348746fc8a0b85d4) - Clamp a numeric rectangle corner radius to half the shorter edge in static SVG, cursor guides, and React Native, so corners on narrow or short rectangles stay circular and match Canvas.

- [#306](https://github.com/TanStack/charts/pull/306) [`04838d6`](https://github.com/TanStack/charts/commit/04838d697935923e120e8d419999ed4af9eea9d0) - Batch tooltip layout reads across charts that share a cursor so moving between data points costs fewer layouts.

- [#303](https://github.com/TanStack/charts/pull/303) [`7068fc4`](https://github.com/TanStack/charts/commit/7068fc4b28d1efb5b3c848096338a0b83672a3aa) - Keep hydrated React charts from replaying entrance motion when Activity restores their effects.

- [#302](https://github.com/TanStack/charts/pull/302) [`7f4c6f5`](https://github.com/TanStack/charts/commit/7f4c6f5f48d316b4febe8514ff0eedf0da53ca5b) - Keep hover focus under a stationary pointer when an SVG or Canvas chart resizes.

## 1.7.0

### Patch Changes

- [#301](https://github.com/TanStack/charts/pull/301) [`5bd3fdd`](https://github.com/TanStack/charts/commit/5bd3fdd1db9fd2ce4eca44ef7fd187cb9a7fd57f) - Keep SVG line and area entrance animations moving smoothly when the chart repaints mid-animation.

## 1.6.1

### Patch Changes

- [#290](https://github.com/TanStack/charts/pull/290) [`6b2e8d5`](https://github.com/TanStack/charts/commit/6b2e8d566dcae7e582ef833a0b35ab85da85a842) - Reuse running aggregates and build history on first access when all cumulative reducers are built-in strings. Avoid intermediate value arrays in rolling reductions.

## 1.6.0

### Minor Changes

- [#165](https://github.com/TanStack/charts/pull/165) [`58f2ac9`](https://github.com/TanStack/charts/commit/58f2ac902397cafd09452f58e3d11793ec4b23ac) - Add `gridSpatialIndex` at `@tanstack/charts/spatial/grid-index`, an opt-in `spatialIndex` factory for dense point charts. It returns exactly the point a linear anchor scan returns, including the earliest-point tie and the `maxDistance` limit, and finds the nearest point center rather than testing mark shapes. Charts that do not import it do not grow.

## 1.5.1

### Patch Changes

- [#276](https://github.com/TanStack/charts/pull/276) [`927e054`](https://github.com/TanStack/charts/commit/927e0542ef638b9ae2345d5f51f6351ce69a697b) - Build mixed Canvas and SVG layers in linear time without repeatedly copying previously collected nodes.

## 1.5.0

### Minor Changes

- [#262](https://github.com/TanStack/charts/pull/262) [`587f708`](https://github.com/TanStack/charts/commit/587f7089da780cfc09a3116b137eb3d2f3ed2dde) - Add optional show and hide delays to the built-in HTML tooltip, with cancellation on target loss, reentry, option updates and destruction. Preserve immediate defaults and inherited motion.

### Patch Changes

- [#235](https://github.com/TanStack/charts/pull/235) [`233d29b`](https://github.com/TanStack/charts/commit/233d29b4fc28ef49acd9517fb3e1dd872cd3759b) - Keep presentation subscribers and animation completion on the newest scene when a subscriber renders another scene.

## 1.4.0

### Minor Changes

- [#260](https://github.com/TanStack/charts/pull/260) [`af1fbe6`](https://github.com/TanStack/charts/commit/af1fbe696130b86804194b49159d7adca8f4c97e) - Expose `composeChartLayers` from `@tanstack/charts/layers` so custom SVG layers can use the shared compositor without retaining Canvas painting code in their bundle.

### Patch Changes

- [#258](https://github.com/TanStack/charts/pull/258) [`0074ed8`](https://github.com/TanStack/charts/commit/0074ed84786c7bbc9d402c41e6ee475d9bbd9b5d) - Match SVG linear-gradient projection on non-square Canvas geometry.

## 1.3.0

### Minor Changes

- [#257](https://github.com/TanStack/charts/pull/257) [`9f5cacf`](https://github.com/TanStack/charts/commit/9f5cacf9cb3c410d89cbfecde17e5e3661b75a84) - Add `scaleUtc` from `@tanstack/charts/scales/time` for Date domains, UTC calendar ticks, inversion and copying without a D3 runtime dependency.

- [#250](https://github.com/TanStack/charts/pull/250) [`278cb92`](https://github.com/TanStack/charts/commit/278cb921a56c785cbb6875d55c1cfc06eb655177) - Add an opt-in raw pointer event stream for DOM chart hosts while preserving pointer focus ownership and falling back to pointermove when unsupported.

### Patch Changes

- [#256](https://github.com/TanStack/charts/pull/256) [`c6f214c`](https://github.com/TanStack/charts/commit/c6f214c5ec07e6795948373d9f1180620e7c7201) - Skip unused presentation-point viewport filtering while focus is idle and avoid filtering twice for pointer focus.

- [#254](https://github.com/TanStack/charts/pull/254) [`e0d0141`](https://github.com/TanStack/charts/commit/e0d01410d39002801ea848538f69d8837cd445db) - Avoid clearing a plain-text tooltip's accessible label twice during each paint.

- [#255](https://github.com/TanStack/charts/pull/255) [`6816b34`](https://github.com/TanStack/charts/commit/6816b34069772dc8d36b420e18cd6e51c470d140) - Keep custom tooltip shadows visible in popover portals instead of clipping them at the host box.

## 1.2.1

### Patch Changes

- [#245](https://github.com/TanStack/charts/pull/245) [`3f2c82e`](https://github.com/TanStack/charts/commit/3f2c82e269888dda867ca6ac42abdec3d56e17a3) - Cap the `solid-js` peer range at `^1`. The previous open-ended `>=` range would accept Solid 2.0.0 once it is released, but these packages are built against Solid 1 and do not work with Solid 2.

## 1.2.0

### Minor Changes

- [#232](https://github.com/TanStack/charts/pull/232) [`9d80699`](https://github.com/TanStack/charts/commit/9d806998e0140b87cce44e53e665a4115270c37e) - Add the opt-in `motionLite()` renderer from `@tanstack/charts/motion/lite` for whole-chart fade entrances and keyed SVG transitions without the full motion engine. Existing `motion()` behavior is unchanged.

### Patch Changes

- [#237](https://github.com/TanStack/charts/pull/237) [`a2e82ab`](https://github.com/TanStack/charts/commit/a2e82ab9b415b54318da2fb2d17be123938a3924) - Accept React Native 0.88 for Expo SDK 58 while preserving React Native 0.86 support.

- [#225](https://github.com/TanStack/charts/pull/225) [`a66cdbf`](https://github.com/TanStack/charts/commit/a66cdbf0d448aa89c0195519a4d526d275c81b95) - Speed up viewport interaction filtering by skipping ownership lookups for visible points and checking axis channels directly for offscreen points.

- [#218](https://github.com/TanStack/charts/pull/218) [`3b8e03c`](https://github.com/TanStack/charts/commit/3b8e03cf7225aa61ca53f85323abc99b796aa7b4) - Let tooltip exits finish when hide is requested repeatedly, and release finished tooltip animations so their effects do not linger.

- [#222](https://github.com/TanStack/charts/pull/222) [`a691036`](https://github.com/TanStack/charts/commit/a691036b07655adda97aa0dc3052428989e2b811) - Measure animation elapsed time from when an update is scheduled, so early or delayed first frames do not shift its timing.

- [#224](https://github.com/TanStack/charts/pull/224) [`01ff033`](https://github.com/TanStack/charts/commit/01ff033022a3d72652bdc368a568e9d8dd116023) - Avoid rebuilding sunburst hit-test boundaries when projecting animation frames.

- [#244](https://github.com/TanStack/charts/pull/244) [`778f2cc`](https://github.com/TanStack/charts/commit/778f2cc6ca174256ba9d9f6cf603af94bb70db8b) - Handle floating-point rounding at treemap plot boundaries and omit empty tiles collapsed outside the plot by inner padding.

## 1.1.0

### Minor Changes

- [#184](https://github.com/TanStack/charts/pull/184) [`df25302`](https://github.com/TanStack/charts/commit/df253029f54c777897afc3240d93a7b91b5649dd) - Add opt-in `fit: 'compress'` for crowded dodge layouts and `axis.ticks.line` for styling or hiding tick stubs independently of labels. Preserve existing layout and tick defaults.

- [#184](https://github.com/TanStack/charts/pull/184) [`2d54fc8`](https://github.com/TanStack/charts/commit/2d54fc8affe5a043c4c803274a0017d10ea73f58) - Pass `brushX` `format` a context naming the `start` or `end` handle it is labeling, so values that mark boundaries between items can produce correct value text for each handle.

### Patch Changes

- [#184](https://github.com/TanStack/charts/pull/184) [`2d54fc8`](https://github.com/TanStack/charts/commit/2d54fc8affe5a043c4c803274a0017d10ea73f58) - Keep the number of selected values when dragging a `brushX` selection with explicit `values`, including when the drag stops at the edge of the plot.

- [#184](https://github.com/TanStack/charts/pull/184) [`2d54fc8`](https://github.com/TanStack/charts/commit/2d54fc8affe5a043c4c803274a0017d10ea73f58) - Remove built-in card styles from custom tooltip bodies and restore them when returning to the built-in tooltip.

- [#184](https://github.com/TanStack/charts/pull/184) [`df25302`](https://github.com/TanStack/charts/commit/df253029f54c777897afc3240d93a7b91b5649dd) - Accept the first resize observer's measurement precision when layout and CSS content dimensions are unchanged, avoiding a spurious resize that cancels entrance motion. Continue responding to actual fractional resizes.

- [#184](https://github.com/TanStack/charts/pull/184) [`c76566f`](https://github.com/TanStack/charts/commit/c76566f1135301e97fc977593a0484a9f96422f6) - Use the scale returned by its range setter so immutable custom scales receive the chart's pixel range without changing their source.

- [#184](https://github.com/TanStack/charts/pull/184) [`2d54fc8`](https://github.com/TanStack/charts/commit/2d54fc8affe5a043c4c803274a0017d10ea73f58) - Look up interaction values by key and snap pointer positions by binary search, so `brushX`, `zoomX`, `handleX`, and cursors with many explicit values stay responsive while dragging.

- [#184](https://github.com/TanStack/charts/pull/184) [`8d9fe64`](https://github.com/TanStack/charts/commit/8d9fe649dac3bdfd8ee2f48526d81fc7dfb24c11) - Mark React chart entries as client components for React Server Component applications. Document where chart definitions belong and how to render a hydration-safe client-only chart.

- [#184](https://github.com/TanStack/charts/pull/184) [`2d54fc8`](https://github.com/TanStack/charts/commit/2d54fc8affe5a043c4c803274a0017d10ea73f58) - Avoid repeating focus callbacks after scene updates when the focused datum and group have not changed. Continue repainting updated geometry and notifying changed data or group membership.

## 1.0.0

### Major Changes

- [#167](https://github.com/TanStack/charts/pull/167) [`6ac2b3c`](https://github.com/TanStack/charts/commit/6ac2b3c31fe10f453f4e8c3749fd388eca109f1d) - Establish the TanStack Charts 1.0 compatibility contract for documented public
  APIs, extension protocols, framework support, and renderer behavior. Keep
  optional capabilities behind their existing import boundaries. React Native
  remains experimental with its documented validation limits.

### Minor Changes

- [#167](https://github.com/TanStack/charts/pull/167) [`548f494`](https://github.com/TanStack/charts/commit/548f494880a628ab3b37e6831e3753909b6303b1) - Allow custom datum groups to own focus paint and transitions with `states.target: 'group'`, avoiding repeated state styling on every child. Evaluate geometry styles only for the scene kinds that support them.

- [#167](https://github.com/TanStack/charts/pull/167) [`548f494`](https://github.com/TanStack/charts/commit/548f494880a628ab3b37e6831e3753909b6303b1) - Allow tick-label opacity callbacks to read live focus and pointer state without
  re-running layout. Preserve inline states and point-set ownership on decorative
  marks without adding interaction targets.

- [#167](https://github.com/TanStack/charts/pull/167) [`548f494`](https://github.com/TanStack/charts/commit/548f494880a628ab3b37e6831e3753909b6303b1) - Add opt-in series hover and keyboard emphasis to interactive color legends.
  Inline states use an independent legend source while interaction focus,
  tooltips, crosshairs, and pinned selection retain their existing owner. Extend
  the SVG, Canvas, and motion renderer protocols to support independent state
  focus, and export the browser control extension types.

  Preserve dot series ownership for legend visibility when `z` supplies the
  default color channel, without filtering independent per-point colors as series.

- [#167](https://github.com/TanStack/charts/pull/167) [`265b20e`](https://github.com/TanStack/charts/commit/265b20ed2df2588df4d4c6a61a4f42bb9e0224e0) - Support focus states on polar and geographic marks, including polar container defaults, per-mark overrides, and existing renderer-neutral state transitions.

### Patch Changes

- [#167](https://github.com/TanStack/charts/pull/167) [`15d65e7`](https://github.com/TanStack/charts/commit/15d65e78769d602a519648e11e04d1795b62547d) - Preserve server-rendered Angular chart nodes during hydration instead of
  replacing them through the initial markup binding. Keep reactive updates and
  teardown owned by the mounted chart renderer.

  Keep the default tooltip template compatible with Angular 19 AOT linking by
  placing the structured-content alias on the primary conditional block.

- [#167](https://github.com/TanStack/charts/pull/167) [`816f5da`](https://github.com/TanStack/charts/commit/816f5da318237194ae10aae78b543af59537dc89) - Reject focus-filtered marks passed to decorative(), including nested composites,
  in TypeScript instead of waiting for the existing runtime error.

- [#167](https://github.com/TanStack/charts/pull/167) [`0cf1061`](https://github.com/TanStack/charts/commit/0cf10617cb47e5ed8a1c9dfeaa3f91aec07cad48) - Order grouped-y keyboard navigation by screen y, top to bottom, with x breaking ties. Horizontal grouped and nearest-point navigation keep their existing order.

- [#167](https://github.com/TanStack/charts/pull/167) [`af25af0`](https://github.com/TanStack/charts/commit/af25af022a7bb9259564536abb52f1dd92a6905a) - Animate mark opacity states from the default opacity when no explicit attribute
  is present, and animate restoration before removing the state-owned attribute.

- [#167](https://github.com/TanStack/charts/pull/167) [`d454440`](https://github.com/TanStack/charts/commit/d45444098e02939e6df3656488c204f61e98cd8c) - Track unmatched SVG children directly during motion updates.

- [#157](https://github.com/TanStack/charts/pull/157) [`b215626`](https://github.com/TanStack/charts/commit/b215626e4730ff1edd82995cdf9d73253b0fd1f1) - Allow exported marks and inferred chart definitions to emit portable TypeScript declarations by exposing the core type declaration module and exporting its chart-spec interfaces.

- [#167](https://github.com/TanStack/charts/pull/167) [`ab3e6cf`](https://github.com/TanStack/charts/commit/ab3e6cfabc887365fe3401a65f80f10a48a89194) - Allow `strokeDasharray` in dot, bar, rect, area, and text mark state styles.
  Renderers already apply these state dash patterns; the public types now accept them.

- [#167](https://github.com/TanStack/charts/pull/167) [`5b67714`](https://github.com/TanStack/charts/commit/5b677142e73b2f4a9b9457b73aa6b51d8298bf52) - Avoid a temporary attribute Set for each SVG node during chart updates.

- [#167](https://github.com/TanStack/charts/pull/167) [`1770967`](https://github.com/TanStack/charts/commit/177096795746484e01f1464ecb139fa8aaead1a5) - Preserve updated SVG text when switching between direct text and nested text elements, including animated exits.

- [#167](https://github.com/TanStack/charts/pull/167) [`d3c2954`](https://github.com/TanStack/charts/commit/d3c29546010ae1ef0a2eee772ce80164f36fadde) - Track unmatched SVG children directly during updates, preserving keyed identity and exit animations while reducing host bundle size.

## 0.18.0

### Minor Changes

- [#147](https://github.com/TanStack/charts/pull/147) [`956d08e`](https://github.com/TanStack/charts/commit/956d08ec2533a410607e1b8f1b2335a463996203) - Add renderer-neutral radial gradient resources with SVG and React Native fill
  and stroke support, plus exact `objectBoundingBox` Canvas fills. Normalize
  linear coordinates and authored stop order consistently across renderers.

- [#124](https://github.com/TanStack/charts/pull/124) [`7c263fb`](https://github.com/TanStack/charts/commit/7c263fb72e3023f12d8882183cac462114a7e583) - Allow Cartesian axis titles to configure font size, font weight, fill, and
  opacity while retaining automatic guide layout.

- [#124](https://github.com/TanStack/charts/pull/124) [`7c263fb`](https://github.com/TanStack/charts/commit/7c263fb72e3023f12d8882183cac462114a7e583) - Allow definitions and themes to configure the built-in focus ring's radius,
  stroke width, fill, and stroke while preserving the existing boolean behavior
  and defaults.

- [#124](https://github.com/TanStack/charts/pull/124) [`7c263fb`](https://github.com/TanStack/charts/commit/7c263fb72e3023f12d8882183cac462114a7e583) - Add `lineCap` and `lineJoin` options to `lineY` and `lineX`. Both options use
  the renderer-supported `SceneStyle` values and continue to default to `round`.

- [#122](https://github.com/TanStack/charts/pull/122) [`ff287ae`](https://github.com/TanStack/charts/commit/ff287ae0212179aba2b20cd584b6d464a8ba45ef) - Add tree-shakeable, host-measured categorical legend item layouts with
  configurable spacing, typography, label paint, built-in indicator shapes, and
  custom indicator scene renderers.

- [#148](https://github.com/TanStack/charts/pull/148) [`a9f8591`](https://github.com/TanStack/charts/commit/a9f8591d88ed9cc7b8f9cd426363392ef070e8a5) - Add renderer-neutral stroke styling for Cartesian grid rules and axis lines through `grid` and `axis.line` style objects. Authored widths participate in automatic guide margins, and zero-width strokes stay hidden across renderers.

- [#125](https://github.com/TanStack/charts/pull/125) [`aea93f4`](https://github.com/TanStack/charts/commit/aea93f479f198c274a6b131ae9cd617163785c26) - Add configurable focus, modifier, and always wheel activation policies to `zoomX`.

### Patch Changes

- [#124](https://github.com/TanStack/charts/pull/124) [`7c263fb`](https://github.com/TanStack/charts/commit/7c263fb72e3023f12d8882183cac462114a7e583) - Replace XML-invalid control characters and lone surrogates during static SVG serialization.

- [#144](https://github.com/TanStack/charts/pull/144) [`98177d8`](https://github.com/TanStack/charts/commit/98177d8bd3fd75750dfdefaf12b83b2df8ef277b) - Apply a retargeted focused mark's motion settings to structural groups emitted
  by that mark, including phase callbacks and `motion: false`.

- [#124](https://github.com/TanStack/charts/pull/124) [`7c263fb`](https://github.com/TanStack/charts/commit/7c263fb72e3023f12d8882183cac462114a7e583) - Reserve the correct gutter for a positioned axis in a right-to-left container.
  A y scale with `side: 'right'` anchored its tick labels for a left-to-right
  inline direction, so an RTL host painted them across the plot instead of beside
  it. Automatic anchors, fallback measurement, Canvas, native rendering, and SVG
  export now agree on logical `start` and `end` anchors for the host direction.

## 0.17.0

### Minor Changes

- [#142](https://github.com/TanStack/charts/pull/142) [`b6f19c2`](https://github.com/TanStack/charts/commit/b6f19c2c23f5c301b0935a5d8e37d2553e4c944a) - Add physical per-corner and semantic value-end radii for Cartesian bar, rect,
  and cell marks across SVG, Canvas, and React Native renderers.

### Patch Changes

- [#142](https://github.com/TanStack/charts/pull/142) [`b6f19c2`](https://github.com/TanStack/charts/commit/b6f19c2c23f5c301b0935a5d8e37d2553e4c944a) - Relayout DOM charts when a CSS-owned container height changes, including when
  the chart uses a fixed width.

- [#142](https://github.com/TanStack/charts/pull/142) [`b6f19c2`](https://github.com/TanStack/charts/commit/b6f19c2c23f5c301b0935a5d8e37d2553e4c944a) - Support React 18 and React 19 in the web React adapter peer dependencies, and
  avoid layout-effect warnings when rendering either React entry point on the
  server.

## 0.16.2

### Patch Changes

- [#140](https://github.com/TanStack/charts/pull/140) [`b62087f`](https://github.com/TanStack/charts/commit/b62087fff0803167ae3768993b1c88c9aa164623) - Reduce chart mounting work by creating default SVG focus indicators only when needed and avoiding duplicate React client rendering. Speed up SVG serialization and categorical domain inference while preserving server rendering, hydration, chart appearance, and interactions.

## 0.16.1

### Patch Changes

- [#137](https://github.com/TanStack/charts/pull/137) [`03c9636`](https://github.com/TanStack/charts/commit/03c963633a8b3441301a270c0998f626e4980c27) - Highlight the active series in grouped tooltips. Custom tooltip content can use `context.primaryPoint` and `row.active` to show the same highlight when series colors repeat.

## 0.16.0

### Minor Changes

- [#115](https://github.com/TanStack/charts/pull/115) [`3df87d7`](https://github.com/TanStack/charts/commit/3df87d71f0305e5a450c10b66940f76f3e14259a) - Move TanStack Charts into official Alpha on the regular `0.x` release line.

  Chart definitions now require Cartesian scales under `scales.x` and `scales.y`.
  Polar definitions require `scales.angle` and `scales.radius`. The temporary
  pre-Alpha root properties, runtime adapters, and development warnings have been
  removed. Custom mark types should replace `ChartMarkX` and `ChartMarkY` with
  `ChartMarkPointX` and `ChartMarkPointY`, imported from
  `@tanstack/charts/mark/scale-values`. Polar layout callbacks should read the
  reserved mappings from `layout.scales`.

  Reserved scale entries are checked against the marks that use them at the
  precise authored type boundary. A materialized dimension requires a configured
  scale, while an unused dimension requires an explicit `null` entry. Runtime
  validation still checks required reserved entries and channels that actually
  materialize, but type-only scale ownership cannot be recovered after a custom
  mark or stored definition has been erased.

  Fresh built-in mark option literals now reject unsupported properties while
  preserving typed channels, named scale IDs, and generic mark wrappers.

  Exact-zero cells in diverging stacks now stay on their running positive or
  negative baseline instead of drawing false spikes through lower area layers.
  Pinned tooltips now dismiss when the pointer is pressed outside the chart and
  tooltip, so pointer inspection resumes after focus leaves the chart.

## 0.15.0

### Minor Changes

- [#112](https://github.com/TanStack/charts/pull/112) [`7bb0b76`](https://github.com/TanStack/charts/commit/7bb0b762e4d6d7ac7b1b9b8904fb5def482940f3) - Add named Cartesian and polar scale registries with multiple axes, guided
  legacy scale migration, and opt-in per-mark Canvas rendering that composes with
  the default renderer across DOM framework adapters, SSR, focus, and image
  export.

## 0.14.0

### Minor Changes

- [#102](https://github.com/TanStack/charts/pull/102) [`91e2eef`](https://github.com/TanStack/charts/commit/91e2eef1772dc06118ce5aa1e0b388d12bf91918) - Improve definition-driven inference for optional motion renderers, raw chart specs with separate behaviors, responsive chart factories, and decorative marks.

### Patch Changes

- [#104](https://github.com/TanStack/charts/pull/104) [`b7f0710`](https://github.com/TanStack/charts/commit/b7f0710557ac050727feb3503f36aa820ee50a1e) - Inject tooltip motion through a structural renderer capability so motion works across separately bundled package entrypoints.

## 0.13.0

### Minor Changes

- [#96](https://github.com/TanStack/charts/pull/96) [`56567ec`](https://github.com/TanStack/charts/commit/56567ec51902d8af0d0d730f3a31206999cc8438) - Add ShadCN-compatible chart catalog support with renderer-owned tooltip and
  entrance motion, composable stagger timing, motion cascade opt-outs, and
  expanded polar presentation controls.

## 0.12.0

### Minor Changes

- [#90](https://github.com/TanStack/charts/pull/90) [`b9d8c54`](https://github.com/TanStack/charts/commit/b9d8c541ef6a94afdc1812555ee0e4459c81d140) - Add angular grouped focus for radial charts and geometry-backed arc tooltips.

## 0.11.2

### Patch Changes

- [#88](https://github.com/TanStack/charts/pull/88) [`1f720ef`](https://github.com/TanStack/charts/commit/1f720ef3799d37ce0b38fd4cf2e135f6e24f104a) - Ship scenario-driven TanStack Charts skills for visualization design, responsive behavior, migration, interaction, accessibility, debugging, extension, and coordination with the TanStack data and application ecosystem.

## 0.11.1

### Patch Changes

- [#85](https://github.com/TanStack/charts/pull/85) [`11b37ab`](https://github.com/TanStack/charts/commit/11b37ab7ffa9e71a8ec3376ccfeac9797b130768) - Keep animated SVG arc flags valid throughout path interpolation and prevent the
  Angular adapter from mounting its browser host during server rendering.

## 0.11.0

### Minor Changes

- [#81](https://github.com/TanStack/charts/pull/81) [`38ad7e5`](https://github.com/TanStack/charts/commit/38ad7e5749d5480045bbd80b0be4259071570ed8) - Add controlled sunburst drill-down roots, bounded visible depth, and hierarchy-aware polar motion that keeps animated sectors centered. Add funnel and drillable sunburst catalog examples.

## 0.10.0

### Minor Changes

- [#79](https://github.com/TanStack/charts/pull/79) [`39242bd`](https://github.com/TanStack/charts/commit/39242bd95f6d502a8a3e0e17679fc9389ac5a38e) - Let chart containers theme the built-in DOM tooltip surface through inherited
  `--ts-chart-tooltip-*` CSS variables while preserving the existing defaults.

## 0.9.0

### Minor Changes

- [#76](https://github.com/TanStack/charts/pull/76) [`667dd4c`](https://github.com/TanStack/charts/commit/667dd4cd5e7949b9dfac864f416d1686395d6dc7) - Install `@tanstack/charts` once and import compact scales and framework adapters
  from exact package subpaths. Existing package names remain supported for
  compatibility.

## 0.8.0

### Minor Changes

- [#73](https://github.com/TanStack/charts/pull/73) [`35832f7`](https://github.com/TanStack/charts/commit/35832f753fd0e17b5215c76529dd7e4bbc222282) - Harmonize the pre-alpha public API: tighten compact scales, rename responsive,
  control, focus, color, SVG animation, export, reducer, and rolling-window
  contracts, standardize transform callbacks, type composable views and
  host-owned tooltip tokens, share DOM/native interaction policy, and add one
  platform-default runtime theme. DOM and React Native definitions now reject
  cross-host tooltip tokens, while synchronous text measurement receives the
  complete host typography and font scale. Every DOM adapter now exposes the
  host-refined definition type at its chart boundary.

## 0.7.2

## 0.7.1

### Patch Changes

- [#64](https://github.com/TanStack/charts/pull/64) [`c3f1548`](https://github.com/TanStack/charts/commit/c3f15488bb072e446af61c3e7b04797384c5aca5) - Pin packaged documentation and comparison protocol links to the immutable tag
  for the same package version. Release automation now advances those tag links
  together with every visible release-version reference.

## 0.7.0

### Minor Changes

- [#60](https://github.com/TanStack/charts/pull/60) [`38cddc8`](https://github.com/TanStack/charts/commit/38cddc846c8f342aedcd237956a0057155022ae9) - Expose pinned state to tooltip content and item callbacks so built-in and
  framework-rendered tooltips can expand with additional detail when pinned.
  Keep dismissing clicks owned by the tooltip when a framework body unmounts
  during event propagation.

  Standardize public callback parameters as primary data plus a context bag.
  Tooltip `format` and `formatGroup` now receive the same content context as
  `content`; channel accessors use `(datum, { index, data })`; facet, focus,
  legend, and spatial-index extension callbacks move their supporting values
  into named context objects. Controlled signals now receive change reasons in
  `{ reason }`; keyed-selection keys and focus-guide label formatters receive
  their point in `{ point }`; interactive legend item labels receive
  `{ visible }`.

  `ruleX` and `ruleY` now expose axis-specific presentation-only focus anchors, so
  `whenFocused(..., { match: 'x' })` and `whenFocused(..., { match: 'y' })` can
  reveal focused guide rules without making them interaction or tooltip targets.

  Update the published pinned-tooltip catalog case to show the energy overview,
  compact hover summary, and animated pinned detail.

  Preserve distinct source rows in the linear-regression, framed-scatter, and
  many-point-scatter catalog examples when car names and years repeat.

  Keep React Native chart-host focusability aligned with the shared definition
  contract and toggle sticky activation exactly once per accessibility action.

- [#55](https://github.com/TanStack/charts/pull/55) [`a5f9702`](https://github.com/TanStack/charts/commit/a5f97022f90043254e0e0dde174cdf2a63b6a198) - Add renderer-native crosshair rules, categorical cursor bands, labels, and optional intersection markers plus shared focus/free cursor controllers across SVG, Canvas, motion, and React Native rendering. Focus-filtered rule marks now use non-interactive semantic anchors, built-in axis focus modes select the painted mark under the pointer before grouping or snapping, and keyed motion guides remain active through scene updates.

- [`6fd52a8`](https://github.com/TanStack/charts/commit/6fd52a8910c9f933609dce14bffab5277f6325b2) - Add native waffle, optional spatial hexbin, Delaunay link, Voronoi,
  scalar-grid contour, density contour, responsive treemap and sunburst marks,
  responsive Sankey composition, dot dodge layouts, typed wide-to-long fold and
  polar pie transforms, and optional static force-layout and tidy-tree
  transforms. Polar charts add radius- and angle-extending bar marks, responsive
  radius scale ranges, post-scale text and rule offsets, and automatic outside
  text anchors. These marks, layouts, and transforms own their data- or
  plot-space geometry, so examples no longer need to copy scales, author D3
  paths, flip hierarchy coordinates, manually pivot metric fields, calculate
  responsive label radii or bar rings, or hide hierarchy and settled network
  coordinates in case utilities. The exact Sankey entry accepts semantic graph
  rows and composes ordinary child marks over immutable final-pixel node and link
  values without exposing D3 mutation cleanup.

  Resolved dot placement is also extensible through `createDotLayout`, which
  receives final plot bounds, measured coordinates, and radii while Charts keeps
  row identity, interaction, state, and motion ownership. Treemap tiling, Sankey
  alignment, and named static-force factories accept D3-compatible callables in
  addition to the built-in shorthands; all operate over private layout copies and
  retain validation, immutability, and source lineage.

  Cartesian bars add an orientation-neutral `maxThickness` constraint that caps
  their final painted categorical size after grouping and inset, without asking
  definitions to estimate responsive chart bounds. Absolute inline-state inset
  overrides retain their existing semantics without escaping the cap.

  Add eager `boxRows` preparation plus raw-row `boxX` and `boxY` marks with Tukey
  quartiles, observed whiskers, outlier lineage, transposed orientation, and one
  summary interaction target per category. The marks reuse the public semantic
  rows without exposing presentation keys. Add `compositeMark` for namespaced
  composition of ordinary child marks with preserved datum, channel,
  interaction, and motion ownership.

  Stack layouts add inside-out series order and a zero-origin wiggle policy.
  Areas, bars, and row transforms now share D3 inside-out ordering, dense sparse
  cell handling, and a single global baseline translation, so streamgraphs can
  consume tidy source rows without case-owned pivoting or interval generation.
  Anchored stacks additionally translate ordered nonnegative series around a
  named series fraction, so diverging Likert charts can keep counts in ordinary
  bar definitions without manually materializing signed endpoints.

  Add an eager `waterfall` transform for ordered signed contributions, cumulative
  start/end intervals, increase/decrease classification, optional grouped net
  totals, and direct source lineage.

  Add eager `mosaicY` and `mosaicX` transforms for two-dimensional proportional
  intervals over explicitly aggregated category pairs. They preserve semantic
  categories, both normalization totals, stable source order, and direct lineage
  for ordinary rectangle and text marks. Mosaic and pie share an overflow-safe
  proportional interval allocator; waffle keeps its distinct rounded unit-fragment
  and resolved packing policy.

  Add `lineX` as the strict transposed counterpart to `lineY`, sharing grouping,
  keys, gaps, styling, interaction, motion, and renderer-neutral path output.

  Add eager `linearRegressionRowsY` and `linearRegressionRowsX` preparation plus
  `linearRegressionY` and `linearRegressionX` composite marks with centered
  least-squares fits, optional grouped Student-t confidence bands, semantic-domain
  sampling, aggregate lineage, transposed geometry, and one interactive fitted
  line per group. The marks reuse the public semantic rows without exposing
  presentation keys.

  Add `differenceY` and `differenceX` composite marks that split two source-row
  series at exact interpolated crossings, paint stable positive and negative
  lobes, preserve derived lineage, and keep both raw boundary lines interactive.

  Add semantic `ridgelineY` / `ridgelineX` and `violinY` / `violinX` marks for
  prepared normalized profiles. Both derive responsive displacement from complete
  point or band category domains without numeric category surrogates. Ridgelines
  own one-sided overlap and optional outlines; violins own mirrored envelopes
  while binning, normalization, density estimation, and summaries remain explicit
  definition concerns. Tick marks add an optional category-step-relative `span`
  for responsive summary bars without authored endpoint coordinates.

  Add exact-subpath focus guide marks with renderer-neutral rules, markers,
  measured labels, raw datum identity, and stable retargeting keys. Retargetable
  `whenFocused` marks now enter at the active geometry, update through ordinary
  mark motion, preserve interrupted spring velocity, and exit on focus clear
  across SVG, Canvas, and React Native surfaces. Candidate ownership is
  collision-safe for delimiter-containing keys, primitive rows match by value
  and source position, and mark-state transitions no longer override another
  mark's focus motion.

  Add an exact-subpath controlled signal and a controlled interactive categorical
  legend. Applications retain the visible-series snapshot while Charts owns
  domain-ordered toggling, post-domain geometry and focus filtering, responsive
  top or bottom layout, stable native browser buttons, and static SVG fallback.
  Static color and gradient legends also support top or bottom placement.

  Add exact-subpath controlled keyed selection with `keyedSelection` and
  `whenSelected`. Host activation maps ordinary chart points to application keys
  through a controlled signal. Selected marks keep their complete domain
  contribution, then paint only matching point-owned geometry as a decorative
  overlay without duplicate focus or activation targets.

  Add exact-subpath `decorative(mark)` composition. It keeps an ordinary or
  resolved-layout mark's scale contribution, layout measurement, motion,
  post-domain work, and painted geometry while removing interaction ownership and
  exposing `never` point types. This lets one layer in a line-plus-dot composition
  own focus, tooltips, and activation without changing pointer affinity.

  Add exact-subpath `brushX` as a controlled chart behavior. It resolves against
  the final x scale and plot bounds, owns D3 pointer/touch lifecycle, semantic
  snapping, reverse normalization, cancellation, keyboard slider handles, host
  teardown, and a renderer-neutral static fallback. Applications retain the
  accepted range, fixed-window policy, linked-view layout, and persistence.

  Add exact-subpath `continuousCursor` as a controlled chart behavior for an
  unsnapped numeric or temporal x/y position. It resolves both final scales and
  plot bounds, paints rules, a marker, and optional axis labels, owns transient
  pointer/touch previews, click or tap pinning, leave/cancel cleanup, Escape and
  toggle clearing, host teardown, and a renderer-neutral static fallback.
  Applications retain semantic sliders, status text, formatting policy, and
  persistence.

  Add exact-subpath `zoomX` as a controlled continuous horizontal-window
  behavior. It owns focus-gated pointer-anchored wheel zoom, horizontal-wheel and
  drag pan, touch and pinch gestures, keyboard zoom/pan/reset, final-scale
  inversion, clamping, cancellation, accessibility, and host teardown while D3
  Zoom remains private to the optional subpath. Applications retain the accepted
  semantic window, visible-row and y-domain policy, status, reset controls, and
  persistence.

  Add exact-subpath `handleX` as a controlled, candidate-bound horizontal scale
  handle. It owns final-scale track, rule and handle painting, nearest-candidate
  snapping, pointer and touch capture, preview, commit and cancellation, keyboard
  slider semantics, resize synchronization, and host teardown without a D3
  runtime. Applications retain playback or editing state, controls, validation,
  status, and persistence.

  Tooltip definitions add `visibility: 'pinned'` for focusable charts whose rich
  detail should mount only after activation. Pointer pinning now repaints inline
  pinned mark states, and SVG and Canvas restore base paint when tooltip
  dismissal clears focus completely.

  Facet definitions now preserve the datum type and identity emitted by their
  child marks, type group rows as nonempty, and apply motion to the child datum.
  Facets and the new exact-subpath `viewGrid` definition factory share one
  full-chart scene adoption kernel with stable point and mark namespaces.
  `viewGrid` arranges normal child definitions in named fixed/flexible tracks and
  can align or strictly share resolved plot ranges without reserved-domain
  coordinates or manual scene plotting.

  Add exact-subpath `composeViews` for heterogeneous complete chart definitions.
  Opaque `fill`, `grid`, `layer`, and anchored `inset` utilities compose responsive
  frames, while `shareX`, `shareY`, `alignX`, and `alignY` keep scale coordination
  separate from layout. `viewGrid` remains as concise grid syntax over the same
  composition engine. Child pointer and cursor settings now fail explicitly
  instead of disappearing at the adoption boundary; the outer definition owns
  that lifecycle.

  Controlled brush, cursor, and handle behaviors repaint the application-accepted
  snapshot after a rejected terminal proposal. Continuous cursor axes invert the
  resolved scale by default while retaining explicit value mapping and
  coordinate-only overrides. Keyboard-disabled zoom no longer advertises or
  enters focus for keyboard semantics it does not implement.

  Interrupted motion removes exact stale exit nodes and presentation state while
  preserving live replacements. Composite motion inheritance retains authored
  path timing, including rolling-path policy.

  Axis tick labels now accept per-candidate font size, font weight, opacity,
  anchor, and x/y offset values. Accessors receive the semantic tick value,
  stable pre-thinning index, resolved position, and bandwidth; resolved
  presentation participates in thinning, automatic margins, facets, and motion.

### Patch Changes

- [#58](https://github.com/TanStack/charts/pull/58) [`4134429`](https://github.com/TanStack/charts/commit/4134429b49973cf64df1f36123ba8392571562eb) - Add validated rolling path transforms with dynamic y-domain reprojection,
  continuous translated viewports with stationary guides, and a controlled focus
  controller that follows presentation geometry. Default SVG rendering now
  honors scene clips and gradients.

## 0.6.5

### Patch Changes

- [#59](https://github.com/TanStack/charts/pull/59) [`11ba458`](https://github.com/TanStack/charts/commit/11ba4584e6aee639a58e353b5c828b2f3d207f62) - Publish the complete 109-case conformance catalog as per-case React components
  that render their complete SVG during SSR. Catalog data parsing is compatible
  with runtimes that prohibit string code generation, case-local D3 imports are
  declared runtime dependencies, and bundled datasets include source and license
  notices.

  Add `focus: false` for charts that should omit generated focus geometry and
  native focus work. Responsive definitions now retain outer definition options,
  and catalog descriptors and custom views respond to measured width changes
  after SSR. `d3-scale` is declared as a core runtime dependency.

  Catalog components accept the same responsive `aspectRatio` sizing contract as
  React Charts while retaining deterministic initial dimensions for SSR.
  React chart hosts serialize proportional CSS sizing as a unitless value.
  Legend-heavy preview definitions now dedicate their compact layout to the plot.

## 0.6.4

### Patch Changes

- [#51](https://github.com/TanStack/charts/pull/51) [`3fdff48`](https://github.com/TanStack/charts/commit/3fdff48a76e4f7ff563bc2c0b182c7cb563b5a95) - Accept configured D3 scale instances for union-valued axes.

## 0.6.3

### Patch Changes

- [#49](https://github.com/TanStack/charts/pull/49) [`e4b5249`](https://github.com/TanStack/charts/commit/e4b5249ceca9910d990aefc9f8777a8d28e63921) - Keep the built-in primary focus ring when authored focus marks are present, and
  add `focusRing: false` for charts that replace the indicator explicitly.

## 0.6.2

### Patch Changes

- [#47](https://github.com/TanStack/charts/pull/47) [`0eeec7d`](https://github.com/TanStack/charts/commit/0eeec7dbe62d362839820b953a731ae0596206ee) - Clarify that each chart host has one animation owner: the default SVG renderer
  uses `animate`, while `motion()` ignores it and uses definition-level motion
  declarations.

## 0.6.1

### Patch Changes

- [#44](https://github.com/TanStack/charts/pull/44) [`24e65e7`](https://github.com/TanStack/charts/commit/24e65e743ff2897a78f726c3f07d8a5819bb4c7d) - Correct SVG pointer hit testing when the rendered viewport and chart scene use
  different aspect ratios.

## 0.6.0

### Minor Changes

- [#41](https://github.com/TanStack/charts/pull/41) [`515da25`](https://github.com/TanStack/charts/commit/515da25d87b2c2eb4ded774ce45e4050e03bf5e7) - Add the optional `motion()` SVG renderer with tween and physical spring
  transitions, definition-local chart, mark, datum, guide, and focus timing,
  retained interruption velocity, reduced-motion handling, and aligned
  presentation geometry. Add the standalone `createChartSpring` sampler.

## 0.5.1

### Patch Changes

- [#29](https://github.com/TanStack/charts/pull/29) [`681df8e`](https://github.com/TanStack/charts/commit/681df8eb8a39fdfc68452beb04b3f754d0fa98a8) - Resolve default pointer focus against painted mark geometry before applying a
  mark's natural x, y, or two-dimensional fallback. Interaction metadata now
  lives on the resolved scene primitive, so built-in and custom marks share the
  same rectangle, circle, polygon, line, or area geometry used by renderers after
  layout, facets, transforms, clipping, and inline state resolution.

  Facet-local default markers now stay bound to the primary point even when
  another panel has identical channel values; explicit x/y focus marks remain the
  opt-in synchronized-cursor path. Animated bar inset states also preserve the
  quantitative axis and baseline while changing only categorical width or height.

## 0.5.0

## 0.4.0

### Minor Changes

- [#30](https://github.com/TanStack/charts/pull/30) [`d563eba`](https://github.com/TanStack/charts/commit/d563eba5d295dc3ddf60eecd2d8a9bd418aaf635) - Order grouped tooltip rows by rendered mark position by default: top-to-bottom
  for x groups and left-to-right for y groups. Add `visual` as an explicit sort
  policy while preserving color-domain, focus, and custom comparator ordering.

## 0.3.1

### Patch Changes

- [#25](https://github.com/TanStack/charts/pull/25) [`c422a2c`](https://github.com/TanStack/charts/commit/c422a2ce45799d4edd63fdbde7ecb31daa3dae31) - Remove incidental `d3-array` usage from nearest-point lookup, quantile legend
  thresholds, and compact numeric ticks. These paths now use package-owned
  implementations with D3 parity coverage, and compact scales no longer have a
  production D3 dependency.

  Numeric-bin and stack transforms, polar and curve features, and geo features
  continue to own their tree-shakable `d3-array`, `d3-shape`, or `d3-geo`
  implementations as normal dependencies. No peer dependency, caller-supplied
  capability, or public API migration is required.

## 0.3.0

### Minor Changes

- [#15](https://github.com/TanStack/charts/pull/15) [`d9404fa`](https://github.com/TanStack/charts/commit/d9404fa6143cc199b0e224658dfac45e0a10deb7) - Replace the flat axis guide options with composable axis, grid, tick, and
  responsive label configuration. Add shared focus-layer marks, animated inline
  mark states, coordinate-based tooltip anchoring, and unified stack/group
  layouts with inferred stacking.
  Add data-first group, numeric/calendar/two-dimensional bin, window, cumulative,
  rank, normalize, select, and row-stack transforms. Results use named group
  fields, flat row extension, explicit reducers and ordering, source lineage,
  object-bag callbacks, ordinary-function escape hatches, and granular entry
  points.

- [#16](https://github.com/TanStack/charts/pull/16) [`1cb4167`](https://github.com/TanStack/charts/commit/1cb41675e5bf443f255d66d23b455188cecf9b1f) - Allow `link` marks to resolve stroke width and opacity per datum and configure
  their line caps. This supports proportional D3 Sankey links through native mark
  composition instead of a custom scene renderer.

## 0.2.0

### Minor Changes

- [#20](https://github.com/TanStack/charts/pull/20) [`4a8a256`](https://github.com/TanStack/charts/commit/4a8a256c8f0e8c6149b8710ceb1a8acb72779158) - Rename the environment-safe `/portable` entry from `0.1.0` to `/universal`.
  Replace `@tanstack/charts/portable` imports with `@tanstack/charts/universal`.
  The `/types` entry and browser-oriented root exports remain unchanged. The
  universal type surface now includes generic tooltip-extension token contracts
  for non-DOM hosts.

## 0.1.0

### Minor Changes

- [#8](https://github.com/TanStack/charts/pull/8) [`5d143d9`](https://github.com/TanStack/charts/commit/5d143d9c9ed7c2613f3e1b50a9d794ea3c9616b9) - Add environment-safe `/portable` and `/types` entry points while preserving
  the existing browser-oriented root exports.

- Make native tooltips and tooltip portals explicit extensions. Import `tooltip`
  from `@tanstack/charts/tooltip`; replace `tooltip: true` with `tooltip`, dynamic
  booleans with `enabled ? tooltip : false`, and configured objects with
  `{ use: tooltip, ...options }`. Complete definition values use
  `ChartTooltipInput`; `ChartTooltipOptions` remains the options-only type.

  Import `portal` from `@tanstack/charts/tooltip/portal`; replace `portal: true`
  with `portal`, omit `portal: false`, and replace dynamic booleans with
  `enabled ? portal : undefined` inside the configured tooltip object.

## 0.0.2

### Patch Changes

- [#12](https://github.com/TanStack/charts/pull/12) [`5c36a38`](https://github.com/TanStack/charts/commit/5c36a3866d71ad94cbcc934272e2cd7a868065f3) - Keep long Cartesian axis titles contained on compact charts.
