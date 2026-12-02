import Enemy from "./Enemy.js";
import Item from "./Item.js";
import Boss from "./Boss.js";



export async function chargerImagesNames(directory) {
    return new Promise((resolve, reject) => {
        fetch(directory)
            .then(response => {
                if (!response.ok) {
                    throw new Error("Erreur lors du chargement du répertoire : " + response.statusText);
                }
                return response.text();
            })
            .then(html => {
                var parser = new DOMParser();
                var doc = parser.parseFromString(html, "text/html");
                console.log(doc);
                var files = Array.from(doc.querySelectorAll("a"))
                    .map(link => link.getAttribute("href"))
                    .map(name => name.split('/').pop())
                    .filter(name => name.startsWith( "portal") || name.startsWith("item"))
                  
                resolve(files);
            })
            .catch(error => {
                reject(error);
            });
    });
}


export async function chargerConfig(configFile) {
    return new Promise((resolve, reject) => {
        var xhr = new XMLHttpRequest();
        xhr.onreadystatechange = function () {
            if (xhr.readyState === XMLHttpRequest.DONE) {
                if (xhr.status === 200) {
                    var contenu = xhr.responseText;
                    var lignes = contenu.trim().split('\n');
                    var variables = {};
                    for (var i = 0; i < lignes.length; i++) {
                        var ligne = lignes[i];
                        var [variable, cle, valeur] = ligne.trim().split(/[.=]/);
                        if (typeof (variable) != 'undefined' && typeof (cle) != 'undefined' && typeof (valeur) != 'undefined') {
                            console.log(variable + " et " + cle + " et " + valeur);
                            valeur = isNaN(parseInt(valeur)) ? valeur.trim() : parseInt(valeur.trim());
                            if (typeof (variables[variable.trim()]) == 'undefined') variables[variable.trim()] = {};
                            variables[variable.trim()][cle] = valeur;
                        }
                        else {
                            console.log("ligne ignorée " + variable + ", " + cle + " " + valeur);
                        }
                    }
                    console.log(variables);
                    resolve(variables);
                } else {
                    reject(new Error("Erreur lors du chargement du fichier : " + xhr.statusText));
                }
            }
        };
        xhr.open('GET', configFile);
        xhr.send();
    });
}

export function hitByABullet2(victime, balle) {
    var direction = (victime.x < balle.x) ? -1 : 1;
    var projectionDistance = 20;
    victime.x += direction * projectionDistance;
    balle.destroy();
    victime.invincible = true;
    this.time.delayedCall(3000, function () {
        victime.invincible = false;
    }, [], this);
}

export function playerHitByABullet(victime, balle) {
    playerHit.call(this, victime, balle);
    balle.destroy();
}

export function enemyHitByABullet(victime, balle) {
    enemyHit.call(this, victime, balle);
    balle.destroy();
}

export function enemyHitByWeapon(weapon, enemy) {
    if (!weapon.hitTargets) {
        weapon.hitTargets = new Set();
    }
    if (weapon.hitTargets.has(enemy)) {
        return;
    }
    weapon.hitTargets.add(enemy);
    this.sound.play('son_hit', { volume: 1.0 });
    enemyHit.call(this, enemy, weapon);
}

export function enemyHit(victime, balle) {
    if (!victime || !victime.active || !victime.scene) return;

    if (victime.isInvincible() == false) {
        victime.decreaseHealthPoints();

        if (!victime.active) return;

        if (!victime.isDead()) {
            var direction = (victime.x < balle.x) ? -1 : 1;
            var knockbackSpeed = 340;
            var knockbackLift = -100;
            if (victime.body && victime.active) {
                victime.body.setVelocityX(direction * knockbackSpeed);
                victime.body.setVelocityY(knockbackLift);
            } else {
                var projectionDistance = 40;
                victime.x += direction * projectionDistance;
            }
            victime.setInvincible();
        } else {
            if (victime.type == 2 && victime.timerShoot) {
                victime.timerShoot.remove();
            }
            this.sound.play('son_death_enemy', { volume: 3.0 });
            if (victime.active) {
                victime.destroy();
            }
            this.player.addOneKill();
            var interfaceScene = this.scene.get('interfaceJeu');
            interfaceScene.updateKills();
        }
    }
}

export function onDeathLayer(victime, death_layer) {
    do {
        victime.decreaseHealthPoints();
    } while (!victime.isDead() && victime.getLifes() > 0);

    var interfaceScene = this.scene.get('interfaceJeu');
    interfaceScene.afficherCoeurs();

    if (victime.getLifes() > 0) {
        victime.decreaseLife();
        victime.resetHealthPoints();
        interfaceScene.afficherVies();
        interfaceScene.afficherCoeurs();
        victime.resetStatut();
        victime.x = victime.scene.spawnPoint.x;
        victime.y = victime.scene.spawnPoint.y;
    }
    else {
        interfaceScene.scene.stop();
        this.game.config.sceneTarget = "recto";
        this.scene.stop("map_recto");
        this.scene.stop("map_verso");
        this.scene.stop("interface_jeu");
        this.scene.start("lose");
    }
}

export function playerHit(victime, enemy) {
    if (victime.isInvincible() == false) {
        this.sound.play('son_hurt', { volume: 3.5 });
        var interfaceScene = this.scene.get('interfaceJeu');
        victime.decreaseHealthPoints();
        interfaceScene.afficherCoeurs();

        if (victime.isDead()) {
            if (victime.getLifes() > 0) {
                victime.decreaseLife();
                victime.resetHealthPoints();
                interfaceScene.afficherVies();
                interfaceScene.afficherCoeurs();
                victime.resetStatut();
                victime.x = victime.scene.spawnPoint.x;
                victime.y = victime.scene.spawnPoint.y;
            }
            else {
                gameOver.call(this);
            }
        }
        else {
            var direction = (victime.x < enemy.x) ? -1 : 1;
            var projectionDistance = 20;
            victime.x += direction * projectionDistance;
            victime.setInvincible();
        }
    }
}

export function playerHitByAnEnemy(victime, enemy) {
    playerHit.call(this, victime, enemy);
}

export function onKillLayer(victim, kill_layer) {
    playerHit.call(this, victim, kill_layer);
}

export function portalSpawning() {
    var interfaceScene = this.scene.get('interfaceJeu');
    this.player.healthPoints = interfaceScene.playerHealth;
   
    var portalFound = false;

    this.grp_portal.children.iterate(function (portal) {
        if (portal.id == this.game.config.portalTarget) {
            this.spawnPoint.x = portal.x;
            this.spawnPoint.y = portal.y;
            this.player.x = portal.x;
            this.player.y = portal.y;
            this.game.config.portalTarget = null;
            portalFound = true;
            interfaceScene.switchLevel();
            return true;
        }
    }, this);
    if (!portalFound) alert("destination inconnue dans map Recto: ");
}

export function win() {
    var interfaceScene = this.scene.get('interfaceJeu');
    return interfaceScene.winningConditionsOK();
}

export function checkDelay(player, zone) {
    return typeof (zone.associated_timer) == 'undefined';
}

export function printMsg(player, zone) {
    zone.associated_text.setVisible(true);
    if (typeof (zone.associated_timer) == 'undefined') {
        zone.associated_timer = this.time.delayedCall(3000, function () {
            zone.associated_text.setVisible(false);
            zone.associated_timer = undefined;
        }, [], this);
    } else {
        zone.associated_timer.reset({ delay: 3000, paused: false });
        console.log(zone.associated_timer);
    }
}

export function backgroundCreation( background_image_key,  resultFixed, parallax_background_image_key) {
    if (this.textures.exists(background_image_key)) {
       if (resultFixed == false) {
         this.background_image = this.add.image(0,0, background_image_key).setOrigin(0, 0);   
       }
       else {
            this.background_image = this.add.image(this.game.config.width / 2, this.game.config.height / 2, background_image_key);
             this.background_image.setScrollFactor(0);
       }
    }
    if (this.textures.exists(parallax_background_image_key)) {
        this.fond = this.add.tileSprite(0, 0, this.game.config.width, this.game.config.height, parallax_background_image_key).setOrigin(0, 0);
        this.fond.setScrollFactor(0, 0);
        this.fond.setDepth(5);
    }
}

export function playerCreation() {
}

export function groupsCreation() {
    this.grp_bullet_player = this.physics.add.group({ allowGravity: false });
    this.grp_bullet_enemy = this.physics.add.group({ allowGravity: false });
    this.grp_portal = this.physics.add.group({ gravityY: 0 });
    this.grp_enemy = this.physics.add.group();
    this.grp_items = this.physics.add.group({ allowGravity: false });
    this.grp_powerUp = this.physics.add.group({ allowGravity: false });
}

export function commonLayersCreation() {
    this.background_layer = this.map.createLayer("background_layer", [this.tileset, this.tileset_extra], 0, 0);
    this.background_2_layer = this.map.createLayer("background_2_layer", [this.tileset, this.tileset_extra], 0, 0);
    this.platform_layer = this.map.createLayer("platform_layer", [this.tileset, this.tileset_extra], 0, 0);
    this.decoration_back_layer = this.map.createLayer("decoration_back_layer", [this.tileset, this.tileset_extra], 0, 0);
    this.decoration_front_layer = this.map.createLayer("decoration_front_layer", [this.tileset, this.tileset_extra], 0, 0);
    if (this.map.getLayer("Brouillard") != null) {
        this.fog_layer = this.map.createLayer("Brouillard", [this.tileset, this.tileset_extra], 0, 0);
    } else {
        this.fog_layer = null;
    }
   
    this.background_layer.setDepth(10);
    this.background_2_layer.setDepth(20);
    this.platform_layer.setDepth(30);
    this.decoration_back_layer.setDepth(40);
    if (this.fog_layer) {
        this.fog_layer.setDepth(50);
    }
    this.decoration_front_layer.setDepth(60);
    this.platform_layer.setCollisionByExclusion(-1);
}

export function deathLayerCreation() {
    if (this.map.getLayer("death_layer") != null) {
        this.death_layer = this.map.createLayer('death_layer', [this.tileset, this.tileset_extra], 0, 0);
        this.death_layer.setDepth(45);
        this.death_layer.setCollisionByExclusion(-1);
        this.physics.add.overlap(this.player, this.death_layer, onDeathLayer, checkLayoutOverlapWithTiles, this);
    } else {
        this.death_layer = null;
    }
}

export function killLayerCreation() {
    if (this.map.getLayer("kill_layer") != null) {
        this.kill_layer = this.map.createLayer('kill_layer', [this.tileset, this.tileset_extra], 0, 0);
        this.kill_layer.setDepth(45);
        this.kill_layer.setCollisionByExclusion(-1);
        this.physics.add.overlap(this.player, this.kill_layer, onKillLayer, function(player, tile) {
            return tile.index !== -1;
        }, this);
    } else {
        this.kill_layer = null;
    }
}

export function itemCreation() {
    if (this.map.getObjectLayerNames().includes("object_layer")) {
        const tab_objects = this.map.getObjectLayer("object_layer");
        var list_items = tab_objects.objects.filter(function (object) {
            return object.name === "item";
        });

        list_items.forEach(itemElement => {
            var texture = "item_to_collect";
            var item;
            var proprietes = {};
            if (typeof (itemElement.properties) != 'undefined') {
                itemElement.properties.forEach(property => {
                    proprietes[property.name] = property.value;
                }, this);
            
                var style = itemElement.properties.find(property => property.name === "style");
                if (style) {
                    texture = texture + "_" + style.value;
                }
            }
            item = new Item(this, itemElement.x, itemElement.y, texture, proprietes);
            this.grp_items.add(item);
            item.setDepth(49);
        }, this);
    }
    else {
        console.log("calque object_layer non trouvé");
    }
}

export function powerUpCreation() {
    if (this.map.getObjectLayerNames().includes("object_layer")) {
        const tab_objects = this.map.getObjectLayer("object_layer");
        var list_powerUps = tab_objects.objects.filter(function (object) {
            return object.name === "powerUp";
        });
        list_powerUps.forEach(powerUpElement => {
            var powerUp;
            var proprietes = {};
            if (typeof (powerUpElement.properties) != 'undefined') {
                powerUpElement.properties.forEach(property => {
                    proprietes[property.name] = property.value;
                }, this);
            }
            powerUp = new Item(this, powerUpElement.x, powerUpElement.y, "item_" + proprietes.item_type, proprietes);
            this.grp_powerUp.add(powerUp);
            powerUp.setDepth(49);
        }, this);
    }
    else {
        console.log("calque object_layer non trouvé");
    }
}

export function enemiesCreation() {
    if (this.map.getObjectLayerNames().includes("object_layer")) {
        const tab_objects = this.map.getObjectLayer("object_layer");
        var list_enemies = tab_objects.objects.filter(function (object) {
            return object.name.startsWith("enemy_") === true;
        });
        list_enemies.forEach(enemyElement => {
            var enemy;
            var proprietes = {};
            var type = parseInt(enemyElement.name.split('_')[1], 10);
            proprietes.type = type;
            if (typeof (enemyElement.properties) != 'undefined') {
                enemyElement.properties.forEach(property => {
                    proprietes[property.name] = property.value;
                }, this);
            }
            if (type === 4) {
                enemy = new Boss(this, enemyElement.x, enemyElement.y, proprietes);
            } else {
                enemy = new Enemy(this, enemyElement.x, enemyElement.y, proprietes);
            }
            this.grp_enemy.add(enemy);
            enemy.setDepth(49);
            if (typeof enemy.initiateMobility === 'function') {
                enemy.initiateMobility();
            }
        }, this);
    }
    else {
        console.log("calque object_layer non trouvé");
    }
}

export function checkLayoutOverlapWithTiles(player, tile) {
    const layer = tile.tilemapLayer;
    const playerTileUp = layer.getTileAtWorldXY(player.x, player.getTopCenter().y + 1);
    const playerTileDown = layer.getTileAtWorldXY(player.x, player.getBottomCenter().y - 1);
    if (playerTileUp || playerTileDown) {
        return true;
    }
    return false;
}

export function worldsBoundsAndCameraConfiguration() {
    this.physics.world.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
    this.cameras.main.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
    this.cameras.main.setZoom(1.5);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
}

export function powerUpCollect(player, item) {
    item.disableBody(true, true);

    switch (item.proprietes.item_type) {
        case "jump":
            player.increaseJumpHeight(item.proprietes.item_effect);
            break;
        case "double_jump":
            player.enableDoubleJump();
            break;
        case "triple_jump":
            player.enableTripleJump();
            break;
        case "wall_jump":
            player.enableWallJump();
            break;
        case "fly":
            player.enableFlying();
            break;
        case "change":
            player.setNewLook(item.proprietes);
            break;
        case "speed":
            player.increaseSpeed(item.proprietes.item_effect);
            break;
        case "reset":
            player.resetPowerUps();
            break;
        case "shoot":
            player.enableShooting();
            break;
        case "long_shot":
            player.increaseProjectileLength(item.proprietes.item_effect);
            break;
    }
    this.sound.play('son_powerup', { volume: 2.0 });
    this.scene.pause();
    this.scene.launch('dialogBox', { proprietes: item.proprietes, sceneToResume: this.scene.key });
}

export function itemCollect(player, item) {
    player.collectItem(item);
    var interfaceScene = this.scene.get('interfaceJeu');

    if (item.getType() == "collect") {
        interfaceScene.updateItems();
    }
    if (item.getType() == "hearth") {
        interfaceScene.afficherCoeurs();
    }
    if (item.getType() == "key") {
        player.playerProperties.addToInventory(item.proprietes.id);
    }

    this.sound.play('son_item', { volume: 1.5 });
    interfaceScene.addTime(60);
    item.destroy();
}

export function collisionAndOverLapCreation() {
    this.physics.add.collider(this.player, this.platform_layer, null, this.checkLadderSpecifics, this);
    this.physics.add.collider(this.grp_enemy, this.platform_layer);
    this.physics.add.overlap(this.grp_enemy, this.grp_bullet_player, enemyHitByABullet, null, this);
    this.physics.add.overlap(this.player, this.grp_bullet_enemy, playerHitByABullet, null, this);
    this.physics.add.overlap(this.player, this.grp_enemy, playerHitByAnEnemy, null, this);
    this.physics.add.overlap(this.player, this.grp_powerUp, powerUpCollect, null, this);
    this.physics.add.overlap(this.player, this.grp_items, itemCollect, null, this);

    if (this.player.closeCombat == true) {
        this.physics.add.overlap(this.player.weapon, this.grp_enemy, enemyHitByWeapon, null, this);
    }
}

export function setDestinationReachedVictoryCondition() {
    if (this.map.getObjectLayerNames().includes("object_layer")) {
        const tab_objects = this.map.getObjectLayer("object_layer");
        tab_objects.objects.forEach(point => {
            if (point.name == "target") {
                var target = this.physics.add.sprite(point.x, point.y, "destination");
                target.body.allowGravity = false;
                target.setDepth(49);
                this.physics.add.overlap(this.player, target, function (player, target) {
                    player.setDestinationReached(true);
                    this.time.delayedCall(100, function () {
                        if (!this.physics.overlap(player, target)) {
                            player.setDestinationReached(false);
                        }
                    }, [], this);
                }, null, this);
            }
        });
    }
}

export function gameOver() {
    var interfaceScene = this.scene.get('interfaceJeu');
    interfaceScene.scene.stop();
    this.game.config.sceneTarget = "recto";
    this.scene.stop("map_recto");
    this.scene.stop("map_verso");
    this.scene.stop("interface_jeu");
    this.scene.start("lose");
}