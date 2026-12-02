export default class Enemy extends Phaser.Physics.Arcade.Sprite {

    constructor(scene, x, y, properties) {
        super(scene, x, y, "enemy_" + properties.type + "_move_right_SS");
        this.properties = properties;
        this.type = properties.type;
        this.anim_move_right_string = "anim_enemy_" + this.type + "_move_right";
        this.anim_shoot_right_string = "anim_enemy_" + this.type + "_shoot_right";
        this.anim_jump_right_string = "anim_enemy_" + this.type + "_jump_right";

        scene.add.existing(this);

        scene.physics.world.enable(this);
        this.body.setCollideWorldBounds(true);
        this.body.setBounce(0.2);
        this.body.setGravityY(300);

        this.projectileDuration = 1200;
        this.speed = 100;
        this.direction = "right";
        this.isShooting = false;
        this.isMoving = true;
        this.isJumping = false;
        this.isBerserk = false;
        this.invincible = false;

        switch (this.type) {
            case 1:
                this.lifePoints = 2;
                break;
            case 2:
    this.lifePoints = 3;
    this.body.setSize(50, 100);
    this.body.setOffset(40, 80);
    break;
case 3:
    this.lifePoints = 5;
    this.body.setSize(50, 100);
    this.body.setOffset(40, 80);
    break;
            case 4:
                this.lifePoints = 5;
                break;
            case 5:
                this.lifePoints = 5;
                this.speed = 0;
                this.setTint("0x0000FF");
            default:
                this.lifePoints = 1;
        }

        if (this.type == 2) {
            this.projectileSpeed = 300;
            this.timerShoot = this.scene.time.addEvent({
                delay: Phaser.Math.Between(1000, 3000),
                callback: this.fireBullet,
                callbackScope: this,
                loop: true
            });
        }

        if (this.type == 3) {
            this.monTimer = this.scene.time.addEvent({
                delay: Phaser.Math.Between(2000, 6000),
                callback: function () {
                    if (!this.active || !this.body) return;
                    if (this.isJumping == false) {
                        this.setVelocityY(-250);
                        this.isJumping = true;
                    }
                },
                args: [],
                callbackScope: this,
                repeat: -1
            });
        }

        if (this.type == 4) {
            this.body.setAllowGravity(false);
            this.body.allowGravity = false;

            this.destinationID = parseInt(this.properties.destination);

            this.scene.tweens.add({
                targets: this,
                x: this.scene.destinations[this.destinationID].x,
                y: this.scene.destinations[this.destinationID].y,
                duration: 2000,
                yoyo: true,
                repeat: -1,
                delay: 0,
                onYoyo: function () {
                    this.flipX = true;
                },
                onYoyoScope: this,
                onRepeat: function () {
                    this.flipX = false;
                },
                onRepeatScope: this,
            });
        }

        if (this.type == 5) {
            this.look = this.scene.time.addEvent({
                delay: Phaser.Math.Between(1000, 3000),
                callback: function () { this.flipX = !this.flipX; },
                callbackScope: this,
                loop: true
            });
        }
    }

    initiateMobility() {
        if (this.type != 4) {
            this.setVelocityX(this.speed);
        }
    }

    update() {
        // Vérification que l'ennemi est toujours valide
        if (!this.active || !this.body) return;

        if (this.type == 3) {
            if (Math.abs(this.y - this.scene.player.y) < 500 &&
                Math.abs(this.x - this.scene.player.x) < 200) {
                this.isBerserk = true;
                if (this.x > this.scene.player.x) this.direction = "left";
                else this.direction = "right";
            }
            else {
                this.isBerserk = false;
            }
        }
        if (this.body.blocked.down == true) this.isJumping = false;

        if (this.type != 4 && this.type != 5) {
            if (this.direction == "left" && this.isJumping == false) {
                if (this.body.velocity.x == 0) this.setVelocityX(-40);
                if (this.isBerserk == true) {
                    this.setVelocityX(-120);
                }
                else {
                    var coords = this.getBottomLeft();
                    var tuileSuivante = this.scene.platform_layer.getTileAtWorldXY(
                        coords.x,
                        coords.y + 10
                    );
                    if (tuileSuivante == null || this.body.blocked.left) {
                        this.direction = "right";
                        this.setVelocityX(40);
                    }
                }
            } else if (this.direction == "right" && this.isJumping == false) {
                if (this.body.velocity.x == 0) this.setVelocityX(40);
                if (this.isBerserk == true) {
                    this.setVelocityX(120);
                }
                else {
                    var coords = this.getBottomRight();
                    var tuileSuivante = this.scene.platform_layer.getTileAtWorldXY(
                        coords.x,
                        coords.y + 10
                    );
                    if (tuileSuivante == null || this.body.blocked.right) {
                        this.direction = "left";
                        this.setVelocityX(-40);
                    }
                }
            }

            if (this.direction == "right") {
                this.flipX = false;
            } else {
                this.flipX = true;
            }
        }

        if (this.isShooting) {
            this.anims.play(this.anim_shot_right_string, true);
        } else if (this.isJumping) {
            this.anims.play(this.anim_jump_right_string, true);
        } else {
            this.anims.play(this.anim_move_right_string, true);
        }
    }

    decreaseHealthPoints() {
        this.lifePoints--;
    }

    getHealthPoints() {
        return this.lifePoints;
    }

    isDead() {
        return this.lifePoints == 0;
    }

    fireBullet() {
        if (!this.active || !this.body) return;

        if ((this.scene.player.x < this.x && this.direction == "left") ||
            (this.scene.player.x > this.x && this.direction == "right")
        ) {
            var projectile = this.scene.physics.add.sprite(this.x, this.y, 'bullet');
            this.scene.grp_bullet_enemy.add(projectile);
            projectile.body.allowGravity = false;
            var enemyProjectileSpeed = this.projectileSpeed;
            if (this.flipX) {
                projectile.setVelocityX(-enemyProjectileSpeed);
            } else {
                projectile.setVelocityX(enemyProjectileSpeed);
            }
            projectile.setFlipX(projectile.body.velocity.x < 0);
            projectile.setDepth(200);

            this.scene.time.delayedCall(this.projectileDuration, function () {
                projectile.destroy();
            }, [], this);
            this.timerShoot.delay = Phaser.Math.Between(1000, 3000);
        }
    }

    setInvincible() {
        this.invincible = true;
        this.setTint("0x00FF00");
        this.blinkAnimation = this.scene.tweens.add({
            targets: this,
            alpha: 0.3,
            duration: 150,
            ease: 'Linear',
            repeat: -1,
            yoyo: true
        });

        this.scene.time.delayedCall(1500, () => {
            if (!this.active) return;
            this.invincible = false;
            this.clearTint();
            this.alpha = 1;
            this.blinkAnimation.stop();
        }, [], this);
    }

    isInvincible() {
        return this.invincible;
    }
}