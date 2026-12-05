export function el(tag, props = {}, children = []) {
  const element = document.createElement(tag);

  if (props.className) {
    element.className = props.className;
  }

  if (props.text !== undefined) {
    element.textContent = props.text;
  }

  if (props.attributes) {
    for (const [name, value] of Object.entries(props.attributes)) {
      element.setAttribute(name, value);
    }
  }

  if (props.onClick) {
    element.addEventListener("click", props.onClick);
  }

  for (const child of children) {
    if (child instanceof Node) {
      element.append(child);
    } else {
      element.append(document.createTextNode(String(child)));
    }
  }

  return element;
}

export function formatPrice(priceCents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(priceCents / 100);
}

export function formatDate(date) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
}