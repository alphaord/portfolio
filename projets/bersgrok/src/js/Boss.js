export default class Boss extends Phaser.Physics.Arcade.Sprite {

    constructor(scene, x, y, proprietes) {
        super(scene, x, y, 'enemy_4_move_right');
        this.scene = scene;

        scene.add.existing(this);
        scene.physics.world.enable(this);

        this.maxHealthPoints = 30;
        this.healthPoints = this.maxHealthPoints;
        this.phase = 1;
        this._isDead = false;
        this._invincible = false;
        this._active = false;

        this.body.setCollideWorldBounds(true);
        this.body.setGravityY(300);
        this.setDepth(49);
        this.setScale(2);
        this.body.setSize(25, 32);
        this.body.setOffset(3, 16);

        this.speed = 70;
        this.isCharging = false;
        this._shootCooldown = false;
        this._chargeCooldown = false;
        this.attackCount = 0;
        this.isStunned = false;

        this.glitchOverlay = null;
        this.glitchTimer = null;
        this.glitchSprites = [];

        this.setVisible(false);
        this.body.enable = false;
    }

    activate() {
        if (this._active || this._isDead) return;
        this._active = true;

        this.setVisible(true);
        this.body.enable = true;
        this.setAlpha(0);

        this.scene.tweens.add({ targets: this, alpha: 1, duration: 600, ease: 'Power2' });
        this.scene.cameras.main.flash(400, 100, 0, 150);
        this.createHealthBar();
        this.createGlitchOverlay();
        this.startTimers();
        this.scene.sound.stopAll();
        this.scene.sound.play('son_boss', { loop: true });

        if (this.scene.anims.exists('anim_enemy_4_move_right')) {
            this.anims.play({ key: 'anim_enemy_4_move_right', repeat: -1 });
        }
    }

    // ===================================
    //   GLITCH
    // ===================================

    createGlitchOverlay() {
        var camW = this.scene.cameras.main.width;
        var camH = this.scene.cameras.main.height;
        this.glitchOverlay = this.scene.add.rectangle(
            camW / 2, camH / 2, camW, camH, 0xff0000, 0
        ).setScrollFactor(0).setDepth(190);
    }

    spawnGlitchImage(x, y, scaleX, scaleY, angle, alpha) {
        if (!this.scene.textures.exists('glitch')) return;

        var img = this.scene.add.image(x, y, 'glitch')
            .setScrollFactor(0).setDepth(191).setAlpha(0)
            .setScale(scaleX, scaleY).setAngle(angle);

        this.glitchSprites.push(img);

        this.scene.tweens.add({ targets: img, alpha: alpha, duration: 300, ease: 'Power2' });
        this.scene.tweens.add({
            targets: img,
            y: y + Phaser.Math.Between(-10, 10),
            duration: Phaser.Math.Between(1200, 2500),
            yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
        });
    }

    triggerGlitch() {
        if (!this.glitchOverlay || this._isDead) return;

        var ratio = this.healthPoints / this.maxHealthPoints;
        var intensity = 1 - ratio;
        var camW = this.scene.cameras.main.width;
        var camH = this.scene.cameras.main.height;
        var colors = [0xff0066, 0x00ffff, 0xff00ff, 0xffff00, 0x00ff88];

        this.scene.cameras.main.shake(150 + intensity * 300, 0.003 + intensity * 0.015);

        var color = colors[Math.floor(Math.random() * colors.length)];
        this.glitchOverlay.setFillStyle(color, 0.05 + intensity * 0.15);
        this.scene.time.delayedCall(80, () => {
            if (this.glitchOverlay) this.glitchOverlay.setFillStyle(0xff0000, 0);
        });

        if (ratio <= 0.9 && this.glitchSprites.length === 0) {
            this.spawnGlitchImage(0, 0, 0.6, 0.5, 180, 0.35);
            this.spawnGlitchImage(camW, camH, 0.5, 0.6, 0, 0.3);
        }

        if (ratio <= 0.7 && this.glitchSprites.length === 2) {
            this.spawnGlitchImage(camW, 0, 0.7, 0.55, 90, 0.4);
            this.spawnGlitchImage(0, camH, 0.65, 0.5, 270, 0.35);
            this.spawnGlitchImage(camW / 2, 0, 0.8, 0.6, 180, 0.35);
            this.spawnGlitchImage(camW / 2, camH, 0.8, 0.6, 0, 0.35);
        }

        if (ratio <= 0.5 && this.glitchSprites.length === 6) {
            this.spawnGlitchImage(0, camH / 2, 0.6, 1.0, 270, 0.5);
            this.spawnGlitchImage(camW, camH / 2, 0.6, 1.0, 90, 0.5);
            this.spawnGlitchImage(camW / 4, 0, 0.7, 0.6, 180, 0.45);
            this.spawnGlitchImage(camW * 0.75, 0, 0.7, 0.6, 180, 0.45);
            this.spawnGlitchImage(camW / 4, camH, 0.7, 0.6, 0, 0.45);
            this.spawnGlitchImage(camW * 0.75, camH, 0.7, 0.6, 0, 0.45);

            this.scene.time.delayedCall(120, () => {
                if (!this.glitchOverlay || this._isDead) return;
                var c2 = colors[Math.floor(Math.random() * colors.length)];
                this.glitchOverlay.setFillStyle(c2, 0.12);
                this.scene.time.delayedCall(60, () => {
                    if (this.glitchOverlay) this.glitchOverlay.setFillStyle(0, 0);
                });
            });

            if (!this.glitchTimer) {
                this.glitchTimer = this.scene.time.addEvent({
                    delay: 500, loop: true,
                    callback: () => {
                        if (this._isDead || !this.glitchOverlay) return;
                        this.scene.cameras.main.shake(100, 0.006);
                        var c = colors[Math.floor(Math.random() * colors.length)];
                        this.glitchOverlay.setFillStyle(c, 0.1);
                        this.scene.time.delayedCall(70, () => {
                            if (this.glitchOverlay) this.glitchOverlay.setFillStyle(0, 0);
                        });
                    }
                });
            }
        }

        if (ratio <= 0.25) {
            this.glitchSprites.forEach(s => {
                if (s && s.active) s.setAlpha(Math.min(s.alpha + 0.02, 0.75));
            });
        }
    }

    destroyGlitch() {
        if (this.glitchOverlay) { this.glitchOverlay.destroy(); this.glitchOverlay = null; }
        if (this.glitchTimer) { this.glitchTimer.remove(false); this.glitchTimer = null; }
        this.glitchSprites.forEach(s => { if (s) s.destroy(); });
        this.glitchSprites = [];
    }

    // ===================================
    //   RESET
    // ===================================

    resetState() {
        this.scene.tweens.killTweensOf(this);
        this.stopTimers();

        this.isStunned = false;
        this.isCharging = false;
        this._shootCooldown = false;
        this._chargeCooldown = false;
        this.attackCount = 0;
        this._invincible = false;

        this.body.setVelocityX(0);
        this.body.setVelocityY(0);
        this.alpha = 1;

        this.clearTint();
        if (this.phase === 2) {
            this.setTint(0xaa00ff);
            this.body.setAllowGravity(false);
            this.body.setGravityY(0);
        } else {
            this.body.setAllowGravity(true);
            this.body.setGravityY(300);
        }

        if (this.hpLabel) {
            this.hpLabel.setText(this.phase === 2 ? '☠ BOSS FINAL - PHASE 2 ☠' : '⚔ BOSS FINAL ⚔');
        }
    }

    // ===================================
    //   INTERFACE COMPATIBLE fonctions.js
    // ===================================

    isInvincible() { return this._invincible; }
    isDead() { return this._isDead; }

    decreaseHealthPoints() {
        if (!this._active) return;
        this.healthPoints--;
        this.updateHealthBar();

        var ratio = this.healthPoints / this.maxHealthPoints;
        var bossMusic = this.scene.sound.get('son_boss');
        if (bossMusic) {
            bossMusic.setRate(0.5 + (ratio * 0.5));
        }
        this.triggerGlitch();

        if (this.healthPoints <= this.maxHealthPoints / 2 && this.phase === 1) {
            this.switchToPhase2();
        }
    }

    setInvincible() {
        this._invincible = true;
        this.setTint(0xFF0000);

        this.scene.time.delayedCall(600, () => {
            if (this._isDead) return;
            this._invincible = false;
            this.clearTint();
            this.alpha = 1;
            if (this.isStunned) this.setTint(0xffff00);
            else if (this.phase === 2) this.setTint(0xaa00ff);
        });
    }

    // ===================================
    //   BARRE DE VIE
    // ===================================

    _getCamDimensions() {
        var zoom = this.scene.cameras.main.zoom;
        var camW = this.scene.cameras.main.width / zoom;
        var camH = this.scene.cameras.main.height / zoom;
        return { camW, camH };
    }

    createHealthBar() {
        var { camW, camH } = this._getCamDimensions();

        this.hpBarBg = this.scene.add.rectangle(camW / 2, camH - 20, 400, 18, 0x222222)
            .setScrollFactor(0).setDepth(200).setOrigin(0.5);
        this.hpBar = this.scene.add.rectangle(camW / 2 - 200, camH - 20, 400, 18, 0x00cc44)
            .setScrollFactor(0).setDepth(201).setOrigin(0, 0.5);
        this.hpLabel = this.scene.add.text(camW / 2, camH - 38, '⚔ BOSS FINAL ⚔', {
            fontSize: '13px', fill: '#ffffff', fontStyle: 'bold'
        }).setOrigin(0.5).setScrollFactor(0).setDepth(202);
    }

    updateHealthBar() {
        if (!this.hpBar) return;
        var { camW } = this._getCamDimensions();
        var ratio = Math.max(0, this.healthPoints / this.maxHealthPoints);
        this.hpBar.x = camW / 2 - 200;
        this.hpBar.width = 400 * ratio;
        if (ratio > 0.5) this.hpBar.setFillStyle(0x00cc44);
        else if (ratio > 0.25) this.hpBar.setFillStyle(0xffaa00);
        else this.hpBar.setFillStyle(0xff2200);
    }

    destroyHealthBar() {
        if (this.hpBarBg) this.hpBarBg.destroy();
        if (this.hpBar) this.hpBar.destroy();
        if (this.hpLabel) this.hpLabel.destroy();
    }

    // ===================================
    //   PHASES
    // ===================================

    switchToPhase2() {
        this.phase = 2;
        this.attackCount = 0;

        this.scene.cameras.main.shake(600, 0.025);
        this.scene.cameras.main.flash(300, 150, 0, 255);
        this.setTint(0xaa00ff);
        this.body.setAllowGravity(false);
        this.body.setGravityY(0);

        this.scene.tweens.add({ targets: this, y: this.y - 130, duration: 700, ease: 'Power2' });

        this.speed = 140;
        this.stopTimers();
        this.startTimers();

        if (this.hpLabel) this.hpLabel.setText('☠ BOSS FINAL - PHASE 2 ☠');
    }

    // ===================================
    //   ÉTOURDISSEMENT
    // ===================================

    stun() {
        if (this.isStunned || this._isDead) return;
        this.isStunned = true;

        this.scene.tweens.killTweensOf(this);
        this.stopTimers();
        this.isCharging = false;
        this._chargeCooldown = false;

        this.body.setVelocityX(0);
        this.body.setVelocityY(0);
        this.body.setAllowGravity(true);
        this.body.setGravityY(50);

        this.setTint(0xffff00);
        this.scene.tweens.add({ targets: this, alpha: 0.55, duration: 350, yoyo: true, repeat: -1 });

        if (this.hpLabel) this.hpLabel.setText('☠ BOSS - ÉTOURDI ☠');

        this.scene.time.delayedCall(5000, () => {
            if (this._isDead) return;
            this.resetState();
            this.startTimers();
        });
    }

    // ===================================
    //   TIMERS
    // ===================================

    startTimers() {
        this.shootTimer = this.scene.time.addEvent({
            delay: this.phase === 2 ? 1400 : 2500,
            callback: this.shoot, callbackScope: this, loop: true
        });
        this.chargeTimer = this.scene.time.addEvent({
            delay: this.phase === 2 ? 2500 : 4000,
            callback: this.charge, callbackScope: this, loop: true
        });
    }

    stopTimers() {
        if (this.shootTimer) { this.shootTimer.remove(false); this.shootTimer = null; }
        if (this.chargeTimer) { this.chargeTimer.remove(false); this.chargeTimer = null; }
    }

    // ===================================
    //   ATTAQUES
    // ===================================

    shoot() {
        if (this._isDead || this._shootCooldown || this.isStunned || !this.scene.player) return;

        var player = this.scene.player;
        var angle = Math.atan2(player.y - this.y, player.x - this.x);
        var nbShots = this.phase === 2 ? 3 : 1;

        for (var i = 0; i < nbShots; i++) {
            this.spawnProjectile(angle + (i - Math.floor(nbShots / 2)) * 0.18, 200, i * 180);
        }

        this._shootCooldown = true;
        this.scene.time.delayedCall(600, () => { this._shootCooldown = false; });

        if (this.phase === 2 && !this.isStunned) {
            this.attackCount++;
            if (this.attackCount >= 3) {
                this.attackCount = 0;
                this.scene.time.delayedCall(800, () => { if (!this.isStunned) this.stun(); });
            }
        }
    }

    spawnProjectile(angle, speed, delay) {
        this.scene.time.delayedCall(delay, () => {
            if (this._isDead) return;
            var proj = this.scene.physics.add.sprite(this.x, this.y, 'bullet');
            proj.body.allowGravity = false;
            proj.setDepth(48);
            proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
            proj.setFlipX(Math.cos(angle) < 0);
            proj.setTint(0xcc00ff);
            this.scene.grp_bullet_enemy.add(proj);
            this.scene.time.delayedCall(3000, () => { if (proj && proj.active) proj.destroy(); });
        });
    }

    charge() {
        if (this._isDead || this.isCharging || this._chargeCooldown || this.isStunned || !this.scene.player) return;

        this.isCharging = true;
        this._chargeCooldown = true;

        var dirX = this.scene.player.x > this.x ? 1 : -1;
        var chargeSpeed = this.phase === 2 ? 480 : 320;

        this.body.setVelocityX(0);
        this.scene.tweens.add({
            targets: this, alpha: 0.3, duration: 80, yoyo: true, repeat: 3,
            onComplete: () => {
                if (this._isDead || this.isStunned) {
                    this.isCharging = false;
                    this._chargeCooldown = false;
                    this.alpha = 1;
                    return;
                }
                this.alpha = 1;
                this.body.setVelocityX(dirX * chargeSpeed);
                this.setFlipX(dirX < 0);
                this.scene.time.delayedCall(550, () => {
                    if (this._isDead) return;
                    this.body.setVelocityX(0);
                    this.isCharging = false;
                    this.scene.time.delayedCall(800, () => { this._chargeCooldown = false; });
                });
            }
        });
    }

    // ===================================
    //   MORT
    // ===================================

    die() {
        if (this._isDead) return;
        this._isDead = true;

        // Sauvegarder la référence AVANT tout destroy
        var gameScene = this.scene.scene;

        this.scene.sound.stopAll();
        this.scene.tweens.killTweensOf(this);
        this.stopTimers();
        this.body.setVelocityX(0);
        this.body.setVelocityY(0);
        this.body.setAllowGravity(false);

        this.scene.cameras.main.shake(1000, 0.04);
        this.scene.cameras.main.flash(600, 255, 50, 0);

        this.scene.tweens.add({
            targets: this,
            alpha: 0, scaleX: 4, scaleY: 4, angle: 180,
            duration: 3000, ease: 'Power3',
            onComplete: () => {
                this.destroyHealthBar();
                this.destroyGlitch();
                this.destroy();
                gameScene.get('map_verso').time.delayedCall(3000, () => {
                    var interfaceScene = gameScene.get('interfaceJeu');
                    if (interfaceScene) interfaceScene.scene.stop();
                    gameScene.stop('map_verso');
                    gameScene.start('win');
                });
            }
        });
    }

    // ===================================
    //   UPDATE
    // ===================================

    update() {
        if (!this._active || this._isDead || !this.scene || !this.scene.player) return;

        if (this.isStunned) {
            this.body.setVelocityX(0);
            return;
        }

        var player = this.scene.player;

        if (!this.isCharging) this.setFlipX(player.x < this.x);

        if (this.phase === 1 && !this.isCharging) {
            this.body.setVelocityX((player.x > this.x ? 1 : -1) * this.speed);
        }

        if (this.phase === 2 && !this.isCharging) {
            this.body.setVelocityX((player.x > this.x ? 1 : -1) * this.speed);
            this.body.setVelocityY((player.y > this.y ? 1 : -1) * (this.speed * 0.6));
        }

        if (this.healthPoints <= 0) this.die();
    }
}