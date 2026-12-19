// @ts-check
// Small DOM helpers of the breeding page: elements, and the chips that say what an animal has.
import { icon } from './pets.js';

/**
 * What a chip shows: an icon of the Joust icon sheet or a colour swatch, and a word or two.
 * @typedef {{ label: string, icon?: string, colour?: string }} ChipLike
 */

/**
 * A new element with a class and children.
 * @param {string} tag
 * @param {string} [className]
 * @param {...(Node | string)} children
 * @returns {HTMLElement}
 */
export function el(tag, className = '', ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/**
 * The element of the page with this id.
 * @param {string} id
 * @returns {HTMLElement}
 */
export const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * A button that does something when it is pressed.
 * @param {string} className
 * @param {(Node | string)[]} children
 * @param {() => void} press
 * @returns {HTMLButtonElement}
 */
export function button(className, children, press) {
  const node = /** @type {HTMLButtonElement} */ (el('button', className, ...children));
  node.type = 'button';
  node.addEventListener('click', press);
  return node;
}

/**
 * A chip: icon or swatch, and the word for it. A ghost chip is a trait that is carried hidden.
 * @param {ChipLike} trait
 * @param {boolean} [ghost]
 * @returns {HTMLElement}
 */
export function chip(trait, ghost = false) {
  /** @type {Node} */
  let mark;
  if (trait.icon) mark = icon(trait.icon);
  else {
    const swatch = el('span', 'swatch');
    swatch.style.background = trait.colour ?? '';
    mark = swatch;
  }
  const node = el('span', ghost ? 'chip ghost' : 'chip', mark, el('span', 'word', trait.label));
  node.title = ghost ? `hidden: ${trait.label}` : trait.label;
  return node;
}

/**
 * A row of chips.
 * @param {ChipLike[]} traits
 * @param {boolean} [ghost]
 * @returns {HTMLElement[]}
 */
export const chips = (traits, ghost = false) => traits.map((trait) => chip(trait, ghost));
