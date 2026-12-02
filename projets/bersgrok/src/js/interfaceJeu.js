import PlayerConfig from "./PlayerConfig.js";
import * as fct from "./fonctions.js";

// Scène Interface de jeu : contient les points de vie, le nombre de vie, les objectifs
// éléments raffraichis à chaque chargement 
export default class interfaceJeu extends Phaser.Scene {

    // constructeur de la classe
    constructor() {
        super({
            key: "interfaceJeu" //  ici on précise le nom de la classe en tant qu'identifiant
        });
    }

    create() {
        this.playerProperties = new PlayerConfig(this.game.config);
        this.remainingEnemies = this.sys.settings.data.remainingMonsters;
        this.remainingItems = this.sys.settings.data.remainingItems;
        this.destinationReached = false;
        this.enemis_to_kill = this.sys.settings.data.remainingMonsters;;
        this.items_to_collect = this.sys.settings.data.remainingItems;;
        this.currentLevel = "recto";
        // récupération des objectifs dans l'interface
        this.objectives = {};
        this.objectives["kill_them_all"] = this.game.config.objective_kill_them_all;
        this.objectives["collect_all_items"] = this.game.config.objective_collect_all_items;
        this.objectives["reach_destination"] = this.game.config.objective_reach_destination;
        this.objectives["complete_in_time"] = this.game.config.objective_complete_in_time;

        // chronometre
        this.max_time = -1;

        if (this.objectives["complete_in_time"]) {
            this.max_time = this.game.config.objective_max_time;
        }
        this.playerProperties.remainingTime = this.max_time;
        /*
        /*
          if (this.game.config.objective_kill_them_all == false) victoryConditions++;
            if (this.game.config.objective_collect_all_items == false) victoryConditions++;
            if (this.game.config.objective_reach_destination == false) victoryConditions++;
            if (this.game.config.objective_kill_them_all == true && interfaceScene.remainingMonsters == 0) victoryConditions++;
            if (this.game.config.objective_collect_all_items == true && interfaceScene.remainingItems == 0) victoryConditions++;
            if (this.game.config.objective_reach_destination == true && interfaceScene.destinationReached == true) victoryConditions++;
        */
        // zone des coeurs  
        this.heartText = this.add.text(0, 0, 'Points de vie : ', { fontFamily: 'Arial', fontSize: 24, color: '#ffffff' });
        this.heartText.setPosition(30, 18);
        this.heartsGroup = this.add.group();
        this.afficherCoeurs();

        // zone des vies
        this.livesText = this.add.text(0, 0, 'Vies:          X ' + this.getPlayerLife(), { fontFamily: 'Arial', fontSize: 24, color: '#ffffff' });
        var liveSprite = this.add.sprite(0, 0, 'player_move_right_SS').setOrigin(1, 0);
        this.livesText.setOrigin(1, 0);
        this.livesText.setPosition(this.sys.game.config.width - 30, 18);
        liveSprite.setPosition(this.sys.game.config.width - 75, 0);

        // zone des enemis 
        if (this.objectives["kill_them_all"]) {
            this.enemyText = this.add.text(850, 18, 'Ennemis tués : ' + this.playerProperties.kills + '/' + this.enemis_to_kill, { fontFamily: 'Arial', fontSize: 24, color: '#ffffff' });
        }
        // zone des item 
        if (this.objectives["collect_all_items"]) {
            this.itemText = this.add.text(850, 18, 'Items collectés : ' + this.playerProperties.itemsCollected + '/' + this.items_to_collect, { fontFamily: 'futura', fontSize: 32, color: '#ff0000' });
        }
        // affichage alignés en vertical
        if (this.objectives["kill_them_all"] && this.objectives["collect_all_items"]) {
            this.enemyText.setPosition(850, 4);
            this.itemText.setPosition(850, 30);
        }

        // zone du temps restant : création de la barre de temps
        if (this.objectives["complete_in_time"]) {
            this.timeBarWidth = 260;
            this.timeBarHeight = 18;
            this.timeBarX = 520;
            this.timeBarY = 18;

            this.playerProperties.remainingTime = Math.max(1, Math.floor(this.max_time * 0.7));

            this.timeBarBackground = this.add.rectangle(this.timeBarX, this.timeBarY, this.timeBarWidth, this.timeBarHeight, 0x000000, 0.65).setOrigin(0, 0);
            this.timeBarFill = this.add.rectangle(this.timeBarX + 2, this.timeBarY + 2, this.timeBarWidth - 4, this.timeBarHeight - 4, 0x00cc00).setOrigin(0, 0);
            this.timeBarBorder = this.add.rectangle(this.timeBarX, this.timeBarY, this.timeBarWidth, this.timeBarHeight).setOrigin(0, 0).setStrokeStyle(2, 0xffffff, 0.8);
            this.timeBarText = this.add.text(this.timeBarX + this.timeBarWidth / 2, this.timeBarY + this.timeBarHeight / 2, 'Esprit', { fontFamily: 'Arial', fontSize: 14, color: '#ffffff' }).setOrigin(0.5);

            var timerChrono = this.time.addEvent({
                delay: 1000, // ms
                callback:  this.spendOneSecond,
                args: [],
                callbackScope: this,
                repeat: -1
            });

            // Overlay d'assombrissement pour quand le temps est faible
            this.darkenOverlay = this.add.rectangle(
                this.sys.game.config.width / 2,
                this.sys.game.config.height / 2,
                this.sys.game.config.width,
                this.sys.game.config.height,
                0x000000,
                0
            ).setScrollFactor(0).setDepth(1000);

            this.updateTime();
        }

    }

    switchLevel() {
       console.log("changement de level");

        if (this.currentLevel === "recto") {
            this.currentLevel = "verso";
        } else {
            this.currentLevel = "recto";
        }
        this.playerProperties.switchLevel(this.currentLevel);
  
        return this.currentLevel;
    }

    afficherVies() {
        // Positionnez-le en haut à droite de l'écran
        this.livesText.setText('Vies:          X ' + this.getPlayerLife(), { fontFamily: 'Arial', fontSize: 24, color: '#ffffff' });
    }
    afficherCoeurs() {
        // Supprimer tous les anciens cœurs affichés
        this.heartsGroup.clear(true, true);

        // Position initiale pour les cœurs
        let x = 200;
        let y = 18;

        // Boucle pour afficher les cœurs en fonction du nombre de points de vie
        for (let i = 0; i < this.getPlayerHealth(); i++) {
            let heart = this.add.image(x, y, 'coeur').setOrigin(0, 0);
            heart.setDisplaySize(24, 24); // Ajuster l'échelle si nécessaire
            x += 28; // Espacement entre les cœurs
            this.heartsGroup.add(heart);
        }
    }

    updateKills() {
        if (this.objectives["kill_them_all"])
        this.enemyText.setText('Ennemis tués : ' + this.playerProperties.kills + '/' + this.enemis_to_kill);
    }

    updateItems() {
               if (this.objectives["collect_all_items"]) {
        this.itemText.setText('Items collectés : ' + this.playerProperties.itemsCollected + '/' + this.items_to_collect);
               }
    }

    updateTime() {
        if (!this.objectives["complete_in_time"]) return;

        var ratio = Phaser.Math.Clamp(this.playerProperties.remainingTime / this.max_time, 0, 1);
        var fillWidth = Math.max(0, (this.timeBarWidth - 4) * ratio);
        this.timeBarFill.width = fillWidth;

        console.log("updateTime called - ratio:", ratio, "remainingTime:", this.playerProperties.remainingTime, "max_time:", this.max_time);

        if (ratio <= 0.25) {
            this.timeBarFill.setFillStyle(0xff0000);
            this.timeBarText.setText('Solitude');
            // Assombrissement progressif : plus le ratio est bas, plus l'écran s'assombrit
            // De 0.25 à 0, alpha varie de 0 à 0.5
            var darkenAlpha = Phaser.Math.Clamp(0.5 * (0.25 - ratio) / 0.25, 0, 0.5);
            if (this.darkenOverlay) {
                this.darkenOverlay.setAlpha(darkenAlpha);
                console.log("Setting darken alpha to:", darkenAlpha);
            } else {
                console.error("darkenOverlay is null or undefined!");
            }
        } else if (ratio <= 0.5) {
            this.timeBarFill.setFillStyle(0xffcc00);
            this.timeBarText.setText('Dépression');
            // Quand on repasse au-dessus de 0.25, l'overlay disparaît progressivement
            if (this.darkenOverlay) {
                this.darkenOverlay.setAlpha(0);
            }
        } else {
            this.timeBarFill.setFillStyle(0x00cc00);
            this.timeBarText.setText('Esprit');
            if (this.darkenOverlay) {
                this.darkenOverlay.setAlpha(0);
            }
        }
    }

    addTime(amount) {
        if (!this.objectives["complete_in_time"]) return;
        this.playerProperties.remainingTime = Math.min(this.max_time, this.playerProperties.remainingTime + amount);
        this.updateTime();
    }

    spendOneSecond() {
        if (this.getRemainingTime() > 0) {
            this.playerProperties.remainingTime -= 3;
            this.updateTime();
        }
        else if (this.getRemainingTime() <= 0) {
            this.playerProperties.remainingTime = 0;
            this.updateTime();
            fct.gameOver.call(this);
        }
    }

    getRemainingTime() {
        return this.playerProperties.remainingTime;
    }

    getPlayerLife() {
        return this.playerProperties.lifes;
    }

    getPlayerHealth() {
        return this.playerProperties.health;
    }

    setDestinationReached(reachedValue) {
        this.playerProperties.destinationReached = reachedValue;
    }

    launchWinScene() {
        this.scene.stop();
        this.game.config.sceneTarget = "recto";
        this.scene.stop("map_recto");
        this.scene.stop("map_verso");
        this.scene.stop("interface_jeu");
        this.scene.start("win");
    }

    winningConditionsOK() {
        if (this.objectives["kill_them_all"] && this.playerProperties.kills < this.enemis_to_kill ) return false;
        if (this.objectives["collect_all_items"] && this.playerProperties.itemsCollected < this.items_to_collect ) return false;
        if (this.objectives["reach_destination"] && this.playerProperties.destinationReached == false) return false;
        return true;
    }

}