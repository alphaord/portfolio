import * as fct from "./fonctions.js";
import Player from "./Player.js";
import Enemy from "./Enemy.js";
import Item from "./Item.js";
import Boss from "./Boss.js";

var grp_portal;
export default class map_verso extends Phaser.Scene {
  spawnPoint = [];

  constructor() {
    super({ key: "map_verso" });
  }
  preload() {
  }

  create() {

    this.mapReversed = this.sys.settings.data.reverseMap;
    fct.playerCreation.call(this);
    this.player = new Player(this, 100, 150, "player_move_right_SS");

    // Joueur 2x plus grand sur map_verso
    this.player.setScale(2);
    this.player.body.setSize(25, 32);
    this.player.body.setOffset(3, 16);
    this.player.body.setMaxVelocityY(400);
this.player.refreshBody();  

    this.cursor = this.input.keyboard.createCursorKeys();

    fct.groupsCreation.call(this);

    this.map = this.make.tilemap({ key: 'map_verso' });
    this.tileset = this.map.addTilesetImage('tileset_image', 'tileset_image');
    this.tileset_extra = this.map.addTilesetImage('tileset_image_extra', 'tileset_image_extra');

    fct.backgroundCreation.call(this, "main_background_verso", this.game.config.fixedBackgroundVerso, "main_background_over_parallax_effect_verso");
    fct.commonLayersCreation.call(this);
    fct.killLayerCreation.call(this);
    fct.deathLayerCreation.call(this);

    if (this.map.getLayer("ladder_layer") != null) {
      this.ladder_layer = this.map.createLayer('ladder_layer', this.tileset, 0, 0);
      this.ladder_layer.setDepth(45);
      this.physics.add.overlap(this.player, this.ladder_layer, fct.onLadder, null, this);
    } else {
      this.ladder_layer = null;
    }

    fct.worldsBoundsAndCameraConfiguration.call(this);

    this.actionKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W);

    const tab_objects = this.map.getObjectLayer("object_layer");
    this.destinations = [];
    tab_objects.objects.forEach(point => {
      if (point.name == "destination") {
        point.properties.forEach(property => {
          if (property.name == "id") {
            this.destinations[parseInt(property.value)] = {};
            this.destinations[parseInt(property.value)].x = point.x;
            this.destinations[parseInt(property.value)].y = point.y;
            console.log(this.destinations);
            console.log(point.x);
          }
        }, this);
      }
    }, this);

    // Creation des Ennemis (boss inclus, dormant au départ)
    fct.enemiesCreation.call(this);

    // === ZONE D'ACTIVATION DU BOSS ===
    this.boss = null;
    this.grp_enemy.children.iterate(function(enemy) {
      if (enemy instanceof Boss) {
        this.boss = enemy;
      }
    }, this);

    if (this.boss) {
      var bossZoneData = tab_objects.objects.find(function(obj) {
        return obj.name === "boss_zone";
      });

      if (bossZoneData) {
        var bossZone = this.add.zone(bossZoneData.x, bossZoneData.y)
          .setOrigin(0, 0)
          .setSize(bossZoneData.width, bossZoneData.height);
        this.physics.world.enable(bossZone, 0);
        bossZone.body.setAllowGravity(false);
        bossZone.body.moves = false;

        this.physics.add.overlap(this.player, bossZone, function() {
          if (this.boss && !this.boss._active) {
            this.boss.activate();
          }
        }, null, this);

        console.log("[Boss] Zone d'activation créée");
      } else {
        console.warn("[Boss] Aucune zone 'boss_zone' trouvée !");
      }
    }
    // =================================

    fct.powerUpCreation.call(this);
    fct.itemCreation.call(this);

    tab_objects.objects.forEach(point => {
      if (point.name == "portal") {
        var portal_properties = {};
        point.properties.forEach(property => {
           portal_properties[property.name] = property.value;
        }, this);

        var portal_texture;
        if (typeof (portal_properties.style) != 'undefined') {
          portal_texture = "portal_" + portal_properties.style;
        }
        else portal_texture = "portal";
        var portal = this.physics.add.sprite(point.x, point.y, portal_texture);
        portal.id = portal_properties.id;
        portal.target = portal_properties.target;

        if (typeof (portal_properties.key) != 'undefined') {
          portal.locked = true;
          portal.requiredKey = portal_properties.key;        
        }
        else portal.locked = false;

        this.grp_portal.add(portal);
        portal.body.allowGravity = false;

        console.log("[v] portail créé: id " + portal.id + " target : " + portal.target);
        portal.setDepth(47);
        this.physics.add.overlap(this.player, portal, this.portalActivation, function () {
          return (Phaser.Input.Keyboard.JustDown(this.actionKey));
        }, this);
      }
    });

    tab_objects.objects.forEach(point => {
      if (point.name == "target") {
        var target = this.physics.add.sprite(point.x, point.y, "destination");
        target.body.allowGravity = false;
        target.setDepth(49);
        this.physics.add.overlap(this.player, target, function (player, target) {
          var interfaceScene = this.scene.get('interfaceJeu');
          interfaceScene.setDestinationReached(true);
          this.time.delayedCall(100, function () {
            if (!this.physics.overlap(player, target)) {
              interfaceScene.setDestinationReached(false);
            }
          }, [], this);
        }, null, this);
      }
    });

    fct.collisionAndOverLapCreation.call(this);

    // création des textes et zones de texte
    const list_texts_and_zones = this.map.getObjectLayer("text_layer");
    if (list_texts_and_zones != null) {
      var list_texts = list_texts_and_zones.objects.filter(function (object) {
        return object.name === "text";
      });
      var list_zones = list_texts_and_zones.objects.filter(function (object) {
        return object.name === "zone";
      });

      var tab_texts = [];
      list_texts.forEach(txtElement => {
        var texteObject = this.add.text(txtElement.x, txtElement.y, txtElement.text.text, {
          fontFamily: txtElement.text.fontfamily,
          fontSize: txtElement.text.pixelsize,
          color: (typeof(txtElement.text.color) != 'undefined' ? txtElement.text.color : "#000000")
        });
        txtElement.properties.forEach(property => {
          if (property.name == "id") {
            texteObject.id = property.value;
          }
        }, this);
        tab_texts[texteObject.id] = texteObject;
        texteObject.setVisible(false);
        texteObject.setDepth(200);
      }, this);

      list_zones.forEach(zoneElement => {
        var zoneObject = this.add.zone(zoneElement.x, zoneElement.y).setOrigin(0, 0).setSize(zoneElement.width, zoneElement.height);
        this.physics.world.enable(zoneObject, 0);
        zoneObject.body.setAllowGravity(false);
        zoneObject.body.moves = false;
        zoneElement.properties.forEach(property => {
          if (property.name == "id_text") {
            zoneObject.associated_text = tab_texts[property.value];
          }
        }, this);
        this.physics.add.overlap(this.player, zoneObject, fct.printMsg, fct.checkDelay, this);
      }, this);
    }

    if (this.mapReversed == true)
      this.cameras.main.setAngle(180);
  }

  update() {
    if (fct.win.call(this)) {
      this.scene.start("win");
    }
    if (this.game.config.sceneTarget != "verso") return;

    if (this.game.config.portalTarget != null) {
      fct.portalSpawning.call(this);
    }

    this.player.update(this.ladder_layer);

    this.grp_enemy.children.iterate(function(enemy) {
      if (enemy && enemy.active && enemy.update) enemy.update();
    }, this);
  }

  checkLadderSpecifics(player, platform) {
    if (player.verticalDirection == "up" && player.onLadder) {
      if (player.isMoving == true) return true;
      return false;
    }
    if (this.ladder_layer != null && this.cursor.down.isDown) {
      if (player.isMoving == true) return true;
      const TileDown = this.ladder_layer.getTileAtWorldXY(player.x, player.getBottomCenter().y + 1);
      if (TileDown != null) {
        return false;
      }
    }
    return true;
  }

  portalActivation(player, portal) {
    if (portal.locked == true) {
      if (player.playerProperties.isInInventory((portal.requiredKey))) {
        portal.locked = false;
      } 
      else {       
        alert("portail verrouillé, il vous faut la clef num" + portal.requiredKey);
        return;
      }
    }
    
    console.log('[V] activation de potail sur verso, je vais vers recto');
    console.log("[V] direction le portail num" + portal.target);
    this.game.config.portalTarget = portal.target;
    this.game.config.sceneTarget = "recto";
    this.scene.switch("map_recto");
  }

  wake() {
    console.log(this.game.config.portalTarget);
    console.log(this.scene.get('map_recto').target);
  }

  portalSpawnning() {
    var portalFound = false;
    grp_portal.children.iterate(function (portal) {
      if (portal.id == this.game.config.portalTarget) {
        this.player.x = portal.x;
        this.player.y = portal.y;
        this.game.config.portalTarget = null;
        portalFound = true;
        return true;
      }
    }, this);
    if (!portalFound) alert("destination inconnue");
  }

  itemCollision(player, item) {
    item.disableBody(true, true);
    switch (item.proprietes.item_type) {
      case "jump":
        player.increaseJumpHeight(item.proprietes.item_effect);
        break;
    }
    this.scene.pause();
    this.scene.launch('dialogBox', { proprietes: item.proprietes, sceneToResume: this.scene.key });
  }
}