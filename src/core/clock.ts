/** Hora del juego. En la partida real es la del móvil; el modo de pruebas la adelanta para no tener que esperar. */
export const clock = { skip: 0, now: () => Date.now() + clock.skip };
