const size = document.querySelector('#size');
const device = document.querySelector('.device');
size.addEventListener('change', () => { device.dataset.size = size.value; });
