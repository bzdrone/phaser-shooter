// Port of MakeCode Arcade's Chase the Pizza tutorial, including sprite art.
// Copyright (c) Microsoft Corporation. See THIRD_PARTY_NOTICES.md.
import { ArcadeRuntime } from '../core/runtime.js';
import { ArcadeImage } from '../core/image.js';
import { SpriteFlag } from '../core/runtime.js';

const playerArt = `
. . . . . 5 5 5 5 5 5 . . . . .
. . . 5 5 5 5 5 5 5 5 5 5 . . .
. . 5 5 5 5 5 5 5 5 5 5 5 5 . .
. 5 5 5 5 5 5 5 5 5 5 5 5 5 5 .
. 5 5 5 f f 5 5 5 5 f f 5 5 5 .
5 5 5 5 f f 5 5 5 5 f f 5 5 5 5
5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5
5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5
5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5
5 5 f 5 5 5 5 5 5 5 5 5 5 f 5 5
5 5 5 f 5 5 5 5 5 5 5 5 f 5 5 5
. 5 5 5 f 5 5 5 5 5 5 f 5 5 5 .
. 5 5 5 5 f f f f f f 5 5 5 5 .
. . 5 5 5 5 5 5 5 5 5 5 5 5 . .
. . . 5 5 5 5 5 5 5 5 5 5 . . .
. . . . . 5 5 5 5 5 5 . . . . .`;

const pizzaArt = `
. . . . . . b b b b . . . . . .
. . . . . . b 4 4 4 b . . . . .
. . . . . . b b 4 4 4 b . . . .
. . . . . b 4 b b b 4 4 b . . .
. . . . b d 5 5 5 4 b 4 4 b . .
. . . . b 3 2 3 5 5 4 e 4 4 b .
. . . b d 2 2 2 5 7 5 4 e 4 4 e
. . . b 5 3 2 3 5 5 5 5 e e e e
. . b d 7 5 5 5 3 2 3 5 5 e e e
. . b 5 5 5 5 5 2 2 2 5 5 d e e
. b 3 2 3 5 7 5 3 2 3 5 d d e 4
. b 2 2 2 5 5 5 5 5 5 d d e 4 .
b d 3 2 d 5 5 5 d d d 4 4 . . .
b 5 5 5 5 d d 4 4 4 4 . . . . .
4 d d d 4 4 4 . . . . . . . . .
4 4 4 4 . . . . . . . . . . . .`;

export function createPizzaGame({ random = Math.random } = {}) {
    const arcade = new ArcadeRuntime();
    const { sprites, SpriteKind, controller, info } = arcade;
    arcade.backgroundColor = 13; // scene.setBackgroundColor(13) in the tutorial
    const player = sprites.create(ArcadeImage.fromText(playerArt), SpriteKind.Player);
    controller.moveSprite(player);
    // Browser convenience: keep the smiley reachable without leaving the viewport.
    player.setFlag(SpriteFlag.StayInScreen, true);
    const pizza = sprites.create(ArcadeImage.fromText(pizzaArt), SpriteKind.Food);
    sprites.onOverlap(SpriteKind.Player, SpriteKind.Food, () => {
        info.changeScoreBy(1);
        pizza.setPosition(Math.floor(random() * (arcade.width + 1)), Math.floor(random() * (arcade.height + 1)));
        info.startCountdown(3);
    });
    return { arcade, player, pizza, backgroundIndex: 13 };
}
