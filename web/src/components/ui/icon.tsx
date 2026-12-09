import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'arrow-right'
  | 'clock'
  | 'file-plus'
  | 'files'
  | 'logout'
  | 'moon'
  | 'search'
  | 'settings'
  | 'shield'
  | 'sparkles'
  | 'sun'
  | 'trash'
  | 'waypoints'
  | 'x'
  | 'plus'
  | 'pencil'
  | 'key'
  | 'check'
  | 'copy'
  | 'users'
  | 'monitor'
  | 'user'
  | 'lock'
  | 'image'
  | 'alert'
  | 'layout-dashboard'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'chevron-up'
  | 'undo'
  | 'redo'
  | 'zoom-in'
  | 'zoom-out'
  | 'locate'
  | 'maximize'
  | 'minimize'
  | 'list'
  | 'eye'
  | 'eye-off'
  | 'link'
  | 'upload'
  | 'download'
  | 'globe'
  | 'menu'
  | 'summary'
  | 'boundary'
  | 'relationship'
  | 'flag'
  | 'topic-child'
  | 'mindmap'
  | 'panel-right-close'
  | 'panel-right-open'
  | 'save'
  | 'note'
  | 'tag'
  | 'square-check'
  | 'clipboard-list'
  | 'paperclip'
  | 'sticker'
  | 'shapes'
  | 'sigma'
  | 'file'
  | 'folder'
  | 'image-top'
  | 'image-bottom'
  | 'image-left'
  | 'image-right';

const paths: Record<IconName, ReactNode> = {
  'topic-child': <><rect x="3" y="3" width="8" height="6" rx="1.5"/><path d="M7 9v8h6"/><rect x="13" y="13" width="8" height="8" rx="1.5"/><path d="M17 15v4m-2-2h4"/></>,
  mindmap: <><rect x="8" y="9" width="8" height="6" rx="1.5"/><path d="M12 9V4H5m7 0h7M12 15v5H5m7 0h7"/><circle cx="3" cy="4" r="2"/><circle cx="21" cy="4" r="2"/><circle cx="3" cy="20" r="2"/><circle cx="21" cy="20" r="2"/></>,
  'panel-right-close': <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18m-7-6 3-3-3-3"/></>,
  'panel-right-open': <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18m-4-6-3-3 3-3"/></>,
  save: <><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8m-3-6v3"/></>,
  note: <><path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9Z"/><path d="M14 3v7h7M7 14h10M7 17h7"/></>,
  tag: <><path d="M20.5 13.5 12 22l-10-10V2h10l8.5 8.5a2.1 2.1 0 0 1 0 3Z"/><circle cx="7" cy="7" r="1.5"/></>,
  'square-check': <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="m7 12 3 3 7-7"/></>,
  'clipboard-list': <><rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M10 11h5m-5 5h5M8 11h.01M8 16h.01"/></>,
  paperclip: <><path d="m21 11-8.5 8.5a6 6 0 0 1-8.5-8.5L13 2a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8L15 6"/></>,
  sticker: <><path d="M21 13V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8Z"/><path d="M13 21v-6a2 2 0 0 1 2-2h6M7 8h.01M13 8h.01m-6 3a3 3 0 0 0 5 0"/></>,
  shapes: <><path d="m7 3 5 8H2Z"/><circle cx="17" cy="7" r="4"/><rect x="4" y="15" width="7" height="7" rx="1"/><path d="m18 13 4 4-4 4-4-4Z"/></>,
  sigma: <><path d="M19 4H5l7 8-7 8h14"/></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8m-8 4h6"/></>,
  folder: <><path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M3 8h18"/></>,
  // 图片位于文字顶部 / 底部 / 左侧 / 右侧（参考知犀图片工具栏图标样式）
  'image-top': <><rect x="5" y="4" width="14" height="9" rx="1.5"/><path d="M5 17h14M7 20h10"/></>,
  'image-bottom': <><path d="M5 4h14M7 7h10"/><rect x="5" y="11" width="14" height="9" rx="1.5"/></>,
  'image-left': <><rect x="4" y="5" width="9" height="14" rx="1.5"/><path d="M17 7v10M20 9v6"/></>,
  'image-right': <><path d="M4 9v6M7 7v10"/><rect x="11" y="5" width="9" height="14" rx="1.5"/></>,
  flag: <><path d="M5 21V3"/><path d="M5 3h14l-3 5 3 5H5"/></>,
  'arrow-right': <><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></>,
  clock: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
  'file-plus': <><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="M9 15h6"/></>,
  files: <><path d="M15 2H6a2 2 0 0 0-2 2v14"/><path d="M18 2h-7l-3 3v15a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2Z"/><path d="M11 2v4h-4"/></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></>,
  moon: <><path d="M20.985 12.486A9 9 0 1 1 11.514 3.015c.455-.082.896.2 1.023.644.075.263.113.537.113.814a6 6 0 0 0 6 6c.277 0 .551-.038.814-.113.444-.127.726.568.644 1.126Z"/></>,
  search: <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></>,
  settings: <><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.8-.7a8 8 0 0 1-1.7 1l-.3 1.9h-2.8l-.3-1.9a8 8 0 0 1-1.7-1l-1.8.7-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.8.7a8 8 0 0 1 1.7-1l.3-1.9h2.8l.3 1.9a8 8 0 0 1 1.7 1l1.8-.7 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z" transform="translate(-2 -1)"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
  sparkles: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
  trash: <><path d="M3 6h18"/><path d="M8 6V4h8v2m3 0-.9 14H5.9L5 6"/><path d="M10 11v5m4-5v5"/></>,
  waypoints: <><circle cx="6" cy="6" r="3"/><path d="M6 9v6"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></>,
  x: <><path d="M18 6 6 18"/><path d="m6 6 12 12"/></>,
  plus: <><path d="M12 5v14"/><path d="M5 12h14"/></>,
  pencil: <><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></>,
  key: <><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3"/><path d="m17 6 2.5 2.5"/><path d="M14.5 8.5 17 11"/></>,
  check: <><path d="m20 6-11 11-5-5"/></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
  monitor: <><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L7 21"/></>,
  alert: <><path d="M12 9v5"/><path d="M12 17.5v.01"/><path d="M10.3 3.2 2.4 17a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.2a2 2 0 0 0-3.4 0Z"/></>,
  'layout-dashboard': <><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></>,
  'chevron-left': <><path d="m15 18-6-6 6-6"/></>,
  'chevron-right': <><path d="m9 18 6-6-6-6"/></>,
  'chevron-down': <><path d="m6 9 6 6 6-6"/></>,
  'chevron-up': <><path d="m18 15-6-6-6 6"/></>,
  undo: <><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H8"/></>,
  redo: <><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H16"/></>,
  'zoom-in': <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6"/><path d="M8 11h6"/></>,
  'zoom-out': <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M8 11h6"/></>,
  locate: <><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></>,
  maximize: <><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></>,
  // 四角朝内：与 maximize 的朝外箭头正好相反，退出全屏不会认错。
  minimize: <><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M16 3v3a2 2 0 0 0 2 2h3"/><path d="M8 21v-3a2 2 0 0 0-2-2H3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></>,
  list: <><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>,
  'eye-off': <><path d="M10.7 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6"/><path d="M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a10.8 10.8 0 0 0 5.4-1.4"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m2 2 20 20"/></>,
  link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></>,
  globe: <><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z"/></>,
  menu: <><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></>,
  // 概要：左侧几条被汇总的短横线，右侧括号收成一条竖线再引出。
  summary: <><path d="M3 6h6"/><path d="M3 12h6"/><path d="M3 18h6"/><path d="M12 4v16"/><path d="M12 12h6"/></>,
  // 边界：虚线圆角框。
  boundary: <><rect x="3" y="3" width="18" height="18" rx="3" strokeDasharray="3 3"/></>,
  // 联系：两个端点之间的一段弧。
  relationship: <><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="5" r="2.5"/><path d="M7.5 19h4a4 4 0 0 0 4-4V7.5"/></>,
};

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
