const nodes_default = [
  {
    id: 'frame_welcome',
    kind: 'frame',
    x: 40,
    y: 40,
    w: 840,
    h: 500,
    fontSize: 16,
    text: 'Getting Started',
    style: {
      backgroundColor: 'rgba(59, 130, 246, 0.06)',
      borderColor: '#3b82f6',
      color: '#1e3a8a'
    }
  },
  {
    id: 'welcome_1',
    x: 70,
    y: 100,
    fontSize: 18,
    text: '# Welcome to Noteplace\nYour spatial workspace for notes, checklists, diagrams, and images.\n\n#guide #welcome',
    style: {
      backgroundColor: '#fef3c7',
      color: '#1f2937'
    }
  },
  {
    id: 'welcome_2',
    x: 470,
    y: 100,
    fontSize: 16,
    text: '## Quick Controls\n- **New Note**: Click **+ Note** or press `N` or double-click canvas\n- **Move Note**: Left-click and drag any card\n- **Pan Canvas**: Drag empty space, two-finger scroll, or `Space + Drag`\n- **Zoom**: `Ctrl + Scroll`, trackpad pinch, or bottom-right controls\n- **Command Palette**: Press `Ctrl + K`',
    style: {
      backgroundColor: '#dbeafe',
      color: '#1e293b'
    }
  },
  {
    id: 'welcome_3',
    x: 70,
    y: 330,
    fontSize: 16,
    text: '## Today Checklist #tasks\n- [x] Try clicking a checkbox directly\n- [ ] Add your first note with `N`\n- [ ] Connect two notes with arrows\n- [ ] Switch between Canvas and List View',
    style: {
      backgroundColor: '#d1fae5',
      color: '#064e3b'
    }
  },
  {
    id: 'welcome_4',
    x: 470,
    y: 350,
    fontSize: 15,
    text: '### Code & Links #dev\n```js\nconst noteplace = "spatial + markdown";\nconsole.log(noteplace);\n```\n[Markdown Guide](https://www.markdownguide.org/basic-syntax/)',
    style: {
      backgroundColor: '#ede9fe',
      color: '#1f2937'
    }
  }
];

const links_default = [
  {
    id: 'l_welcome_1',
    from: 'welcome_1',
    to: 'welcome_2',
    label: 'Controls',
    color: '#3b82f6'
  },
  {
    id: 'l_welcome_2',
    from: 'welcome_1',
    to: 'welcome_3',
    label: 'Next',
    color: '#10b981'
  }
];

const default_node_style = {
  textAlign: 'left',
  border: 'none',
  color: '#1e293b',
  backgroundColor: 'transparent'
};
