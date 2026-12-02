(() => {
  const catalog = JSON.parse(document.getElementById('map-data').textContent);
  const {topics, links} = catalog;
  const query = document.getElementById('map-query');
  const groupFilter = document.getElementById('map-group-filter');
  const filter = document.getElementById('map-relation-filter');
  const title = document.getElementById('map-selected-title');
  const network = document.getElementById('map-network');
  const count = document.getElementById('map-count');
  const sections = [...document.querySelectorAll('[data-group]')].map(section => ({
    section,
    cards: [...section.querySelectorAll('[data-topic]')].map(card => ({card, topic:topics[card.dataset.topic]})),
  }));
  const aliases = [
    [/傅里叶|傅立叶/g, 'fourier'], [/拉普拉斯/g, 'laplace'], [/麦克斯韦/g, 'maxwell'],
    [/薛定谔/g, 'schrodinger'], [/玻尔兹曼/g, 'boltzmann'], [/牛顿运动定律/g, '牛顿力学'],
    [/格林函数/g, 'green 函数'], [/相对论性/g, '相对论'],
  ];
  let selected = 'quantum-mechanics';

  function element(tag, classes, text) {
    const node = document.createElement(tag);
    if (classes) node.className = classes;
    if (text) node.textContent = text;
    return node;
  }

  function normalize(text) {
    let plain = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
    for (const [pattern, name] of aliases) plain = plain.replace(pattern, name);
    return plain.trim();
  }

  function filterTopics() {
    const words = normalize(query.value).split(/\s+/).filter(Boolean);
    let visible = 0;
    for (const {section, cards} of sections) {
      let groupCount = 0;
      for (const {card, topic} of cards) {
        const searchable = normalize([topic.title, topic.terms, topic.id.replaceAll('-', ' ')].join(' '));
        const match = (groupFilter.value === 'all' || topic.group === groupFilter.value) &&
          words.every(word => searchable.includes(word));
        card.hidden = !match;
        if (match) groupCount++;
      }
      section.hidden = groupCount === 0;
      visible += groupCount;
    }
    count.textContent = `显示 ${visible} / ${Object.keys(topics).length} 个主题`;
    document.getElementById('map-empty').hidden = visible !== 0;
  }

  function clearFilters() {
    query.value = '';
    groupFilter.value = 'all';
    filterTopics();
  }

  function showConnections(id, focus = false) {
    if (!Object.hasOwn(topics, id)) return;
    const topic = topics[id];
    selected = id;
    title.textContent = topic.title;
    const relevant = links.filter(link => (link.source === id || link.target === id) &&
      (filter.value === 'all' || link.kind === filter.value));
    const center = element('div', 'map-network-center');
    center.append(element('strong', '', topic.title), element('p', '', topic.terms));
    const jump = element('a', '', '在分区中定位 ↓');
    jump.href = `#topic-${id}`;
    center.append(jump);
    network.replaceChildren(createSide(relevant.filter(link => link.target === id), false), center,
      createSide(relevant.filter(link => link.source === id), true));
    document.getElementById('map-relation-status').textContent = `${topic.title}，${relevant.length} 条关系`;
    if (focus) title.focus();
  }

  function createSide(connections, outgoing) {
    const side = element('div', 'map-network-side');
    side.append(element('h3', '', outgoing ? '此主题指向 →' : '指向此主题 →'));
    const list = element('ul', 'map-network-list');
    for (const connection of connections) {
      const peer = topics[outgoing ? connection.target : connection.source];
      const item = element('li', 'map-network-card');
      const button = element('button', 'map-link', peer.title);
      button.type = 'button';
      button.dataset.select = peer.id;
      item.append(element('span', `map-kind ${connection.kind}`, connection.label),
        button, element('p', '', connection.note));
      list.append(item);
    }
    side.append(connections.length ? list : element('p', 'hint', '此方向暂无所选类型的联系。'));
    return side;
  }

  function revealTarget() {
    const target = document.getElementById(location.hash.slice(1));
    if (!target) return;
    if (target.hidden || target.closest('[data-group]')?.hidden) {
      clearFilters();
      target.scrollIntoView();
    }
    if (target.dataset.topic) showConnections(target.dataset.topic);
  }

  query.addEventListener('input', filterTopics);
  groupFilter.addEventListener('change', filterTopics);
  filter.addEventListener('change', () => showConnections(selected));
  document.getElementById('map-clear').addEventListener('click', () => {
    clearFilters();
    query.focus();
  });
  document.getElementById('main').addEventListener('click', event => {
    const button = event.target.closest('[data-select]');
    if (button) showConnections(button.dataset.select, true);
    const link = event.target.closest('a[href^="#"]');
    if (link) {
      const target = document.getElementById(link.hash.slice(1));
      if (target?.hidden || target?.closest('[data-group]')?.hidden) clearFilters();
    }
  });
  window.addEventListener('hashchange', revealTarget);
  filterTopics();
  showConnections(selected);
  revealTarget();
  document.documentElement.classList.add('map-ready');
})();
