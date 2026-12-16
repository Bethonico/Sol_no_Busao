function terms(text) {
  return text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '').match(/[\p{L}\p{N}]+/gu) || [];
}

export function createStopPicker(details, onChange) {
  const summary = details.querySelector('summary');
  const choice = summary.querySelector('.stop-choice');
  const input = details.querySelector('input');
  const list = details.querySelector('ul');
  const empty = details.querySelector('.no-stops');
  let stops = [];
  let index;
  let buttons = [];

  function render() {
    const search = terms(input.value);
    buttons = stops.filter(stop => search.every(term => stop.search.includes(term))).map(stop => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = stop.name;
      if (stop.index === index) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => {
        index = stop.index;
        choice.textContent = stop.name;
        details.open = false;
        summary.focus({preventScroll: true});
        onChange();
      });
      return button;
    });
    list.replaceChildren(...buttons.map(button => {
      const item = document.createElement('li');
      item.append(button);
      return item;
    }));
    empty.hidden = buttons.length > 0;
  }

  details.addEventListener('toggle', () => {
    if (!details.open) return;
    input.value = '';
    render();
    input.focus({preventScroll: true});
  });
  input.addEventListener('input', render);
  details.addEventListener('keydown', event => {
    if (event.key === 'Escape' && details.open) {
      details.open = false;
      summary.focus();
      return;
    }
    if (event.target === input && event.key === 'Enter') {
      event.preventDefault();
      buttons[0]?.click();
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const current = buttons.indexOf(event.target);
    if (event.target !== input && current < 0) return;
    const next = current + (event.key === 'ArrowDown' ? 1 : -1);
    const target = buttons[next] || (current === 0 && next === -1 ? input : null);
    if (!target) return;
    event.preventDefault();
    target.focus();
  });

  return {
    get index() { return index; },
    setStops(routeStops, first, end, selected) {
      stops = routeStops.slice(first, end).map(([name], offset) => ({
        name, index: first + offset, search: terms(name).join(' ')
      }));
      index = selected;
      choice.textContent = routeStops[selected][0];
      details.open = false;
    }
  };
}
